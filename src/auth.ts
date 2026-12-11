import { readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import {
	CredentialsError,
	lockLogin,
	prepareLogin,
	readCredentials,
	readLoginSummary,
	withCredentialsLock,
	writeCredentials,
	type Session,
	type StoredLogin,
} from "./credentials";
import { DEFAULT_PRISMIC_HOST, env } from "./env";
import { detectAgent } from "./lib/ai";
import {
	type Auth0Config,
	type DeviceLoginTokens,
	DeviceFlowError,
	type PendingLogin,
	pollDeviceLogin,
	refreshAccessToken,
	revokeRefreshToken,
	startDeviceLogin,
} from "./lib/auth0";
import { openBrowser } from "./lib/browser";
import { CommandError } from "./lib/command";
import { type Lock, LockTimeoutError } from "./lib/lock";
import { createGuest, getUserProfile, isGuestClaimed, validateToken } from "./lib/prismic/client";
import { ForbiddenRequestError, UnauthorizedRequestError } from "./lib/request";
import { sentrySetUser } from "./lib/sentry";
import { dedent } from "./lib/string";
import { appendTrailingSlash } from "./lib/url";
import { readConfig } from "./project";
import {
	forgetTrackedUser,
	getLoginResult,
	recordLogin,
	trackCommandEnd,
	trackUser,
} from "./tracking";

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
// Auth0's device codes expire after 15 minutes.
const LOGIN_WAIT_MS = 15 * 60 * 1000;
const PENDING_POLL_MS = 1000;
const LOGIN_SCOPE = "openid profile email offline_access";
const LEGACY_AUTH_FILE_PATH = new URL(".prismic", appendTrailingSlash(pathToFileURL(homedir())));

type Login = {
	host: string;
	auth0: Auth0Config;
	audience: string;
	startedAt: number;
	resumed: boolean;
	/** A login saved by another command meanwhile changes it. */
	tokenBefore?: string;
	waited: boolean;
	shown?: PendingLogin;
	pending?: PendingLogin;
	/** Set on Ctrl-C, so its cleanup doesn't read as a logout. */
	cancelled?: boolean;
	/** Set once the login is saved, so a later Ctrl-C doesn't call it cancelled. */
	saved?: SavedLogin;
};

type Guest = Omit<NonNullable<Session["guest"]>, "refreshToken">;

type SavedLogin = Pick<StoredLogin, "store" | "storeReason"> & { token: string };
type LoginOutcome =
	| ({ status: "logged-in"; email: string } & SavedLogin)
	| { status: "logged-out" };

type StartedLogin =
	| { status: "pending"; pending: PendingLogin }
	| ({ status: "saved" } & SavedLogin)
	| { status: "logged-out" };

const GUEST_CLAIMED =
	"Your guest account has been claimed. Run `prismic login` to carry on with the account that claimed it.";
const GUEST_DELETED =
	"Your guest account has been deleted, along with its repositories. Run `prismic login` to start again.";

let renewal: Promise<string | undefined> | undefined;
let ended = false;
let guestCheck: Promise<void> | undefined;

let reauthentication: Promise<string> | undefined;
let savedHost: Promise<string | undefined> | undefined;

export async function getToken(): Promise<string | undefined> {
	if (env.PRISMIC_TOKEN) return env.PRISMIC_TOKEN;
	await checkGuest();
	const guest = await getGuest();
	if (guest && guest.disablesAt <= Date.now()) {
		throw new CommandError(
			`Your guest account is disabled and will be deleted ${formatTime(guest.deletesAt)}. Claim it to carry on: ${guest.claimUrl}`,
		);
	}
	return getSessionToken();
}

export async function getHost(): Promise<string> {
	if (env.PRISMIC_HOST) return env.PRISMIC_HOST;
	// Read once, so a command keeps its host even if another command logs in to
	// another host meanwhile.
	savedHost ??= getProjectHost().then(
		async (projectHost) => projectHost ?? (await readLoginSummary()).host,
	);
	return (await savedHost) || DEFAULT_PRISMIC_HOST;
}

// A project knows its host: init writes the region's documentAPIEndpoint, and
// projects on prismic.io have none. Outside a project, the saved login decides.
async function getProjectHost(): Promise<string | undefined> {
	const config = await readConfig().catch(() => undefined);
	if (!config) return;
	if (!config.documentAPIEndpoint) return DEFAULT_PRISMIC_HOST;
	return new URL(config.documentAPIEndpoint).hostname.split(".cdn.")[1];
}

async function getSessionToken(
	options: { forceRefresh?: boolean } = {},
): Promise<string | undefined> {
	const { forceRefresh = false } = options;
	const session = (await readCredentials()).login?.session;
	// Each host has its own Auth0 tenant, so a token works only on its own host.
	if (!session?.refreshToken || session.host !== (await getHost())) return;

	const freshToken = getUnexpiredToken(session, REFRESH_MARGIN_MS);
	if (freshToken && !forceRefresh) return freshToken;

	renewal ??= withCredentialsLock(async (lock) => {
		const { login } = await readCredentials();
		return renewLogin(lock, login, session.accessToken, { canRetry: true });
	}).finally(() => (renewal = undefined));
	try {
		return await renewal;
	} catch (error) {
		// If the renewal fails, a token that hasn't expired still works, unless a
		// server refused it.
		const token = getUnexpiredToken(session);
		const isRenewalError = error instanceof DeviceFlowError || error instanceof CredentialsError;
		if (isRenewalError && token && !forceRefresh) return token;
		throw error;
	}
}

async function renewLogin(
	lock: Lock,
	storedLogin: StoredLogin | undefined,
	staleToken: string | undefined,
	options: { canRetry: boolean },
): Promise<string | undefined> {
	const session = storedLogin?.session;
	if (!storedLogin || !session?.refreshToken || session.host !== (await getHost())) return;

	// Another process renewed it while this one waited for the lock.
	const freshToken = getUnexpiredToken(session, REFRESH_MARGIN_MS);
	if (freshToken && freshToken !== staleToken) return freshToken;

	const { refreshToken, auth0Domain, clientId, host } = session;
	const tokens = await refreshAccessToken(refreshToken, session);
	if (tokens) {
		await writeCredentials(lock, { ...storedLogin, session: { ...session, ...tokens } });
		return tokens.accessToken;
	}

	// A newer refresh token gets one retry, only under the lock, because a
	// refresh that isn't saved would end that session.
	const latest = (await readCredentials()).login;
	if (options.canRetry && latest?.session.refreshToken !== refreshToken && (await lock.isHeld())) {
		return renewLogin(lock, latest, staleToken, { canRetry: false });
	}

	const { pendingLogin } = session;
	const wasGuest = session.guest?.clientId === clientId;
	const guest = wasGuest ? undefined : session.guest;
	await writeCredentials(lock, {
		...storedLogin,
		session: { host, auth0Domain, clientId, pendingLogin, guest },
	});
	if (session.guest && wasGuest) {
		throw new CommandError(session.guest.deletesAt > Date.now() ? GUEST_CLAIMED : GUEST_DELETED);
	}
	ended = true;
}

function getUnexpiredToken(session: Session, marginMs = 0): string | undefined {
	const { accessToken, expiresAt } = session;
	if (accessToken && expiresAt && expiresAt - marginMs > Date.now()) return accessToken;
}

export async function onUnauthorized<T>(
	retry: (init?: Pick<RequestInit, "headers">) => Promise<T>,
	sent: Headers,
): Promise<T | undefined> {
	if (env.PRISMIC_TOKEN || process.env.CI) return;
	// A parallel request may have renewed the token since this one was sent.
	const current = await getToken();
	if (current && sent.get("Authorization") !== `Bearer ${current}`) {
		return retry({ headers: { Authorization: `Bearer ${current}` } });
	}
	if (!reauthentication && !(await isTokenRejected(current))) return;
	reauthentication ??= reauthenticate().finally(() => (reauthentication = undefined));
	const token = await reauthentication;
	return retry({ headers: { Authorization: `Bearer ${token}` } });
}

async function isTokenRejected(token: string | undefined): Promise<boolean> {
	try {
		await validateToken(token, { host: await getHost() });
		return false;
	} catch (error) {
		return error instanceof UnauthorizedRequestError || error instanceof ForbiddenRequestError;
	}
}

export async function reauthenticate(
	options: { browser?: boolean; guest?: boolean } = {},
): Promise<string> {
	const token =
		(await getSessionToken({ forceRefresh: true })) ?? (options.guest && (await startGuest()));
	if (token) return token;
	// A logout keeps the host with an empty client ID, and the website generator saves only the host.
	const summary = await readLoginSummary();
	const loginHost = summary.clientId ? summary.host : undefined;
	const host = await getHost();
	console.error(
		ended
			? "Your login expired."
			: loginHost && loginHost !== host
				? `You are logged in to ${loginHost}, not ${host}. Logging in to ${host} replaces that login.`
				: "You are not logged in.",
	);
	if (options.guest) await printParkedGuest().catch(() => {});
	return logIn(options);
}

export async function logIn(options: { browser?: boolean } = {}): Promise<string> {
	const { browser = false } = options;
	const host = await getHost();
	const config = getAuth0Config(host);
	if (!config) throw new CommandError(`Login isn't available for ${host}. Use PRISMIC_TOKEN.`);
	const { audience, ...auth0 } = config;

	// An agent, or a run without a terminal, may not be on the user's device.
	const isPerson =
		detectAgent() === undefined && process.stdin.isTTY === true && process.stderr.isTTY === true;
	const login: Login = {
		host,
		auth0,
		audience,
		startedAt: Date.now(),
		resumed: false,
		waited: false,
		tokenBefore: (await readCredentials().catch(() => undefined))?.login?.session.accessToken,
	};

	// Only this handler runs on Ctrl-C, so a command like sync can't exit before
	// the login cleans up.
	const handlers = process.rawListeners("SIGINT") as NodeJS.SignalsListener[];
	process.removeAllListeners("SIGINT");
	process.once("SIGINT", async () => {
		login.cancelled = true;
		console.error();
		// Waits for a save in progress, which holds the lock.
		if (login.pending) await setPendingLogin(login.pending, undefined);
		const { resumed, startedAt, saved } = login;
		const result = saved ? "success" : "cancelled";
		recordLogin({
			result,
			resumed,
			startedAt,
			store: saved?.store,
			storeReason: saved?.storeReason,
		});
		const message = saved ? "Logged in to Prismic." : "Login cancelled.";
		process.exitCode = 130;
		trackCommandEnd({ error: message });
		// Exiting right after a write can drop it from a pipe.
		await new Promise((resolve) => process.stderr.write(`${message}\n`, resolve));
		process.exit();
	});

	let outcome: LoginOutcome;
	try {
		outcome = await completeLogin(login, { browser: browser && isPerson });
	} catch (error) {
		recordLogin({
			result: getLoginResult(error),
			resumed: login.resumed,
			startedAt: login.startedAt,
		});
		throw error;
	} finally {
		process.removeAllListeners("SIGINT");
		for (const handler of handlers) process.on("SIGINT", handler);
	}

	const { resumed, startedAt } = login;
	if (outcome.status === "logged-out") {
		recordLogin({ result: "cancelled", resumed, startedAt });
		throw new CommandError("A logout cancelled this login. Run the command again to log in.");
	}
	const { token, email, store, storeReason } = outcome;
	// A command that only waited for another command's login doesn't count it.
	if (login.pending) recordLogin({ result: "success", resumed, startedAt, store, storeReason });
	console.error(`Logged in to Prismic as ${email}`);
	return token;
}

export async function getGuest(): Promise<Guest | undefined> {
	if (env.PRISMIC_TOKEN) return;
	const guest = await readGuest();
	// Past that time, it's gone or about to be, so nothing offers to claim it.
	if (guest && guest.deletesAt > Date.now()) return guest;
}

async function readGuest(): Promise<Guest | undefined> {
	const { guest, clientId, host } = await readLoginSummary();
	if (guest?.clientId === clientId && host === (await getHost())) return guest;
}

// Prismic closes a claimed account, but its saved token can outlive the claim.
// Asked once per command, before anything else uses the token.
export async function checkGuest(): Promise<void> {
	return (guestCheck ??= endGuestIfOver());
}

async function endGuestIfOver(): Promise<void> {
	const guest = await readGuest();
	if (!guest) return;
	const deleted = guest.deletesAt <= Date.now();
	if (!deleted) {
		const token = await getSessionToken();
		const apiUrl = getApiUrl(await getHost());
		if (!token || !(await isGuestClaimed({ token, apiUrl }).catch(() => false))) return;
	}
	await withCredentialsLock(async (lock) => {
		const { login } = await readCredentials();
		if (!login || login.session.guest?.clientId !== login.session.clientId) return;
		const { host, auth0Domain, clientId } = login.session;
		await writeCredentials(lock, { ...login, session: { host, auth0Domain, clientId } });
	});
	throw new CommandError(deleted ? GUEST_DELETED : GUEST_CLAIMED);
}

export async function printParkedGuest(): Promise<void> {
	const summary = await readLoginSummary();
	if (!summary.guest || summary.guest.clientId === summary.clientId) return;

	await withCredentialsLock(async (lock) => {
		const { login } = await readCredentials();
		const parked = login?.session.guest;
		if (!parked || parked.clientId === login.session.clientId) return;

		let guest: typeof parked | undefined;
		if (parked.deletesAt <= Date.now()) {
			console.error(
				"You also had an unclaimed guest account that was deleted, along with its repositories.",
			);
		} else {
			try {
				const { auth0Domain, host } = login.session;
				const { clientId } = parked;
				const tokens = await refreshAccessToken(parked.refreshToken, { auth0Domain, clientId });
				const apiUrl = getApiUrl(host);
				const claimed =
					tokens &&
					(await isGuestClaimed({ token: tokens.accessToken, apiUrl }).catch(() => false));
				// Auth0 may have rotated its token.
				if (tokens && !claimed) guest = { ...parked, refreshToken: tokens.refreshToken };
			} catch {
				// A failure to reach Auth0 says nothing about the account.
				guest = parked;
			}
		}
		await writeCredentials(lock, { ...login, session: { ...login.session, guest } });
		if (guest) {
			console.error(
				`You also have a pending guest account that will be deleted ${formatTime(guest.deletesAt)}. Claim it to keep your work: ${guest.claimUrl}`,
			);
		}
	});
}

// A logout or a login parks a guest account instead of ending it. Auth0
// may have rotated its token while it was in use.
export function parkGuest(session: Session): Session["guest"] {
	const { guest, clientId, refreshToken } = session;
	return guest && refreshToken && guest.clientId === clientId ? { ...guest, refreshToken } : guest;
}

export function formatGuest(guest: Guest, lead = "Guest account"): string {
	const state =
		guest.disablesAt > Date.now()
			? `disabled ${formatTime(guest.disablesAt)}`
			: `disabled, deleted ${formatTime(guest.deletesAt)}`;
	return `${lead}, ${state}. Claim it to keep your work: ${guest.claimUrl}`;
}

function formatTime(time: number): string {
	const minutes = Math.max(0, (time - Date.now()) / 60_000);
	const [value, unit] =
		minutes < 60
			? ([minutes, "minute"] as const)
			: minutes < 48 * 60
				? ([minutes / 60, "hour"] as const)
				: ([minutes / 60 / 24, "day"] as const);
	const relative = new Intl.RelativeTimeFormat("en").format(Math.round(value), unit);
	return `${relative} (${new Date(time).toISOString().slice(0, 16)}Z)`;
}

// Nobody could claim an account started in CI.
async function startGuest(): Promise<string | undefined> {
	const host = await getHost();
	const auth0 = getAuth0Config(host);
	if (!auth0 || process.env.CI) return;

	await withCredentialsLock(async (lock) => {
		const { login } = await readCredentials();
		if (login) {
			// A logout clears the client ID, so the guest account it parked comes
			// back, disabled or not, and nobody gets a new one to get around that. An
			// expired login keeps its client ID, so that one asks to log in again.
			const { guest, clientId, auth0Domain } = login.session;
			if (guest && !clientId && guest.deletesAt > Date.now() && login.session.host === host) {
				const { refreshToken } = guest;
				await writeCredentials(lock, {
					...login,
					session: { host, auth0Domain, clientId: guest.clientId, refreshToken, guest },
				});
			}
			return;
		}

		let guest;
		try {
			guest = await createGuest({ apiUrl: getApiUrl(host) });
		} catch {
			console.error("Couldn't start a guest account.");
			return;
		}
		const store = await prepareLogin(lock);
		await writeCredentials(lock, {
			...store,
			session: {
				host,
				auth0Domain: auth0.auth0Domain,
				clientId: guest.client_id,
				accessToken: guest.access_token,
				refreshToken: guest.refresh_token,
				expiresAt: Date.now() + guest.expires_in * 1000,
				guest: {
					claimUrl: guest.claim_url,
					disablesAt: Date.parse(guest.disables_at),
					deletesAt: Date.parse(guest.deletes_at),
					clientId: guest.client_id,
					refreshToken: guest.refresh_token,
				},
			},
		});
	});
	return getToken();
}

export function getApiUrl(host: string): URL {
	// Tests' fake Auth0 server also serves these routes.
	if (process.env.PROD === "false" && env.PRISMIC_AUTH0_DOMAIN) {
		return new URL(appendTrailingSlash(env.PRISMIC_AUTH0_DOMAIN));
	}
	return new URL(`https://api.internal.${host}/`);
}

// Native client IDs are public.
function getAuth0Config(host: string): (Auth0Config & { audience: string }) | undefined {
	// Tests use a fake Auth0 server. Releases drop this branch, so a stray
	// variable can't send a real login to another tenant.
	if (process.env.PROD === "false" && env.PRISMIC_AUTH0_DOMAIN) {
		return {
			auth0Domain: env.PRISMIC_AUTH0_DOMAIN,
			clientId: env.PRISMIC_AUTH0_CLIENT_ID ?? "",
			audience: "prismic.io",
		};
	}
	if (host === "prismic.io") {
		return {
			auth0Domain: "auth0.prismic.io",
			clientId: "V1yuPKJOHhuHNMR4Oeo2fj5uTCfVebny",
			audience: "prismic.io",
		};
	}
	if (host === "eu.prismic.io") {
		return {
			auth0Domain: "auth0.eu.prismic.io",
			clientId: "kTrHWnmRzYPt2NAsxmveZ7Z5OVzPtsql",
			audience: "eu.prismic.io",
		};
	}
	if (host === "wroom.io" || host === "devops-wroom.com") {
		return {
			auth0Domain: "auth0.wroom.io",
			clientId: "UKxsYw8EcAspkUPRvoFkrO1aj9cA3zkd",
			audience: "prismic.io",
		};
	}
	if (/^[a-z0-9-]+-wroom\.com$/.test(host)) {
		return {
			auth0Domain: "auth0.platform-wroom.com",
			clientId: "Opbx7JjftGb5sgjIWKVx0XDBSrW37say",
			audience: "prismic.io",
		};
	}
}

async function completeLogin(login: Login, options: { browser: boolean }): Promise<LoginOutcome> {
	const loginLock = await lockLoginAfterOthers(login);

	let saved: SavedLogin;
	try {
		const started = await startLogin(login);
		if (started.status === "logged-out") return started;
		if (started.status === "saved") {
			saved = started;
		} else {
			const { pending } = started;
			if (pending.deviceCode !== login.shown?.deviceCode) printLoginPrompt(pending);
			// openBrowser() runs a shell, so the URL from Auth0 can't contain shell
			// syntax, including cmd.exe's %NAME%.
			const href = pending.verificationUriComplete ?? pending.verificationUri;
			if (options.browser && /^https:\/\/[\w\-.:/?=&~+]+$/.test(href) && URL.canParse(href)) {
				openBrowser(new URL(href));
			}
			const tokens = await pollUntilApproved(login, pending);
			if ("status" in tokens) return tokens;
			const stored = await saveLogin(login, pending, tokens);
			if (!stored) return { status: "logged-out" };
			saved = stored;
		}
	} finally {
		await loginLock.release();
	}

	// The profile request also creates the Prismic user for a new social or SSO
	// signup, so it runs right after a login saves its tokens.
	await forgetTrackedUser();
	const profile = await getUserProfile({ getToken: async () => saved.token, host: login.host });
	trackUser(profile);
	sentrySetUser({ id: profile.shortId });
	return { ...saved, status: "logged-in", email: profile.email };
}

async function lockLoginAfterOthers(login: Login): Promise<Lock> {
	const waitUntil = Date.now() + LOGIN_WAIT_MS;
	while (true) {
		// Until the other command saves its code, look for it between tries.
		const timeoutMs = login.shown ? waitUntil - Date.now() : 0;
		try {
			return await lockLogin({ timeoutMs });
		} catch (error) {
			if (!(error instanceof LockTimeoutError)) throw error;
			if (Date.now() >= waitUntil) throw new DeviceFlowError("expired");
		}

		login.waited = true;
		const session = (await readCredentials().catch(() => undefined))?.login?.session;
		login.shown = session && getResumableLogin(session, login);
		if (login.shown) printLoginPrompt(login.shown);
		else await sleep(PENDING_POLL_MS);
	}
}

// Sets `login.pending` under the lock, so a Ctrl-C right after can delete it.
async function startLogin(login: Login): Promise<StartedLogin> {
	return withCredentialsLock(async (lock) => {
		// A saved login that can't be read doesn't stop a new one.
		const credentials = await readCredentials().catch(() => undefined);
		// A failed login keeps the saved login, but a logout deletes it.
		if (login.shown && credentials && !credentials.login) return { status: "logged-out" };
		const stored = credentials?.login;
		const resumable = stored && getResumableLogin(stored.session, login);
		if (resumable) {
			login.pending = resumable;
			login.startedAt = resumable.startedAt;
			login.resumed = true;
			return { status: "pending", pending: resumable };
		}
		const current = stored?.session.host === login.host ? stored : undefined;
		const token = current && getUnexpiredToken(current.session);
		if (login.waited && token && token !== login.tokenBefore) {
			return { status: "saved", token, store: current.store, storeReason: current.storeReason };
		}

		const params = { audience: login.audience, scope: LOGIN_SCOPE };
		const pending = { ...(await startDeviceLogin(params, login.auth0)), host: login.host };
		login.pending = pending;
		login.startedAt = pending.startedAt;
		const store = await prepareLogin(lock);
		// The current session and host stay until the new login replaces them.
		const session = stored?.session ?? {
			host: (await readLoginSummary()).host ?? login.host,
			...login.auth0,
		};
		await writeCredentials(lock, { ...store, session: { ...session, pendingLogin: pending } });
		return { status: "pending", pending };
	});
}

function getResumableLogin(session: Session, login: Login): PendingLogin | undefined {
	const { pendingLogin } = session;
	if (
		pendingLogin &&
		pendingLogin.host === login.host &&
		pendingLogin.auth0Domain === login.auth0.auth0Domain &&
		pendingLogin.clientId === login.auth0.clientId &&
		pendingLogin.expiresAt > Date.now()
	) {
		return pendingLogin;
	}
}

function printLoginPrompt(pending: PendingLogin): void {
	const { userCode, verificationUri, verificationUriComplete } = pending;
	const minutes = Math.max(1, Math.ceil((pending.expiresAt - Date.now()) / 60_000));
	console.error(dedent`
		Open this URL on any device to log in:
		  ${verificationUriComplete ?? verificationUri}
		${verificationUriComplete !== undefined ? `Check that the page shows the code ${userCode}.` : `Enter the code ${userCode}.`}
		Waiting for the login (the code expires in ${minutes} ${minutes === 1 ? "minute" : "minutes"})...
	`);
	if (detectAgent() !== undefined) {
		console.error(
			"Give this URL to the user. If a timeout stops this command before approval, run it again.",
		);
	}
}

async function pollUntilApproved(
	login: Login,
	pending: PendingLogin,
): Promise<DeviceLoginTokens | { status: "logged-out" }> {
	const loggedOut = new AbortController();
	const watcher = setInterval(async () => {
		const stored = await readCredentials().catch(() => undefined);
		if (login.cancelled) return;
		if (stored && stored.login?.session.pendingLogin?.deviceCode !== pending.deviceCode) {
			loggedOut.abort();
		}
	}, PENDING_POLL_MS);
	try {
		return await pollDeviceLogin(pending, {
			signal: loggedOut.signal,
			onUpdate: (next) => setPendingLogin(pending, { ...next, host: login.host }),
		});
	} catch (error) {
		if (error instanceof DeviceFlowError) {
			await setPendingLogin(pending, undefined);
			throw error;
		}
		if (loggedOut.signal.aborted) return { status: "logged-out" };
		throw error;
	} finally {
		clearInterval(watcher);
	}
}

async function setPendingLogin(
	current: PendingLogin,
	next: Session["pendingLogin"],
): Promise<void> {
	await withCredentialsLock(async (lock) => {
		const stored = (await readCredentials()).login;
		if (stored?.session.pendingLogin?.deviceCode !== current.deviceCode) return;
		await writeCredentials(lock, { ...stored, session: { ...stored.session, pendingLogin: next } });
	}).catch(() => {});
}

async function saveLogin(
	login: Login,
	pending: PendingLogin,
	tokens: DeviceLoginTokens,
): Promise<SavedLogin | undefined> {
	return withCredentialsLock(async (lock) => {
		// A saved login that can't be read can't have been logged out.
		const stored = await readCredentials().catch(() => undefined);
		if (stored && stored.login?.session.pendingLogin?.deviceCode !== pending.deviceCode) {
			await revokeRefreshToken(tokens.refreshToken, pending).catch(() => {});
			return;
		}

		// Keeps the store the pending login used. Choosing again could fall back to
		// a file if the keychain locked during the wait.
		const store = stored?.login
			? { store: stored.login.store, storeReason: stored.login.storeReason }
			: await prepareLogin(lock);
		const previous = stored?.login?.session;
		const guest = previous?.host === login.host ? parkGuest(previous) : undefined;
		const session = { host: login.host, ...login.auth0, ...tokens, guest };
		await writeCredentials(lock, { ...store, session });
		login.saved = { ...store, token: tokens.accessToken };
		// The new login is saved first, so a failed revoke only leaves the
		// previous session to expire.
		if (previous?.refreshToken && previous.guest?.clientId !== previous.clientId) {
			await revokeRefreshToken(previous.refreshToken, previous).catch(() => {});
		}
		return login.saved;
	});
}

export async function cleanupLegacyAuthFile(): Promise<void> {
	let contents: string;
	try {
		contents = await readFile(LEGACY_AUTH_FILE_PATH, "utf-8");
	} catch {
		return;
	}

	try {
		const json = JSON.parse(contents);
		if (!json || (json.latestKnownVersion === undefined && json.lastUpdateCheckAt === undefined)) {
			return;
		}
	} catch {
		return;
	}

	try {
		await rm(LEGACY_AUTH_FILE_PATH, { force: true });
	} catch {}
}

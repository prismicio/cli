#!/usr/bin/env node

import { parseArgs } from "node:util";

import packageJson from "../package.json" with { type: "json" };
import {
	cleanupLegacyAuthFile,
	formatGuest,
	getGuest,
	getHost,
	getToken,
	printParkedGuest,
} from "./auth";
import router from "./commands";
import { UPDATE_NOTIFIER_STATE_PATH } from "./config";
import { CredentialsError, readLoginSummary } from "./credentials";
import { env } from "./env";
import { getErrorMessage } from "./error";
import { DeviceFlowError } from "./lib/auth0";
import { CommandError } from "./lib/command";
import { getUserProfile, McpError } from "./lib/prismic/client";
import {
	BadRequestError,
	ForbiddenRequestError,
	NetworkError,
	NotFoundRequestError,
	UnauthorizedRequestError,
	UnknownRequestError,
} from "./lib/request";
import { sentryCaptureError, sentrySetTag, sentrySetUser, setupSentry } from "./lib/sentry";
import { initUpdateNotifier } from "./lib/update-notifier";
import {
	getFullCommand,
	getTrackedUserId,
	initTracking,
	isTelemetryEnabled,
	trackCommandEnd,
	trackCommandStart,
	trackUser,
} from "./tracking";

const KNOWN_ERRORS = [
	CommandError,
	McpError,
	NetworkError,
	NotFoundRequestError,
	UnauthorizedRequestError,
	ForbiddenRequestError,
	BadRequestError,
	UnknownRequestError,
	DeviceFlowError,
	CredentialsError,
];

const REPORTED_KNOWN_ERRORS = [BadRequestError, UnknownRequestError];

await main();

async function main(): Promise<void> {
	await initUpdateNotifier({
		npmPackageName: packageJson.name,
		statePath: UPDATE_NOTIFIER_STATE_PATH,
	});

	cleanupLegacyAuthFile().catch(() => {});

	const {
		positionals: [command = ""],
		values: { version, help },
	} = parseArgs({
		options: { version: { type: "boolean", short: "v" }, help: { type: "boolean", short: "h" } },
		allowPositionals: true,
		strict: false,
	});

	if (version) {
		console.info(packageJson.version);
		return;
	}

	if (!help) {
		const host = await getHost();
		// Reads only the plain-text fields, so commands that don't use the login
		// never wait on the keychain.
		const summary = env.PRISMIC_TOKEN ? {} : await readLoginSummary();
		const loggedIn = Boolean(env.PRISMIC_TOKEN || summary.expiresAt);

		const telemetryEnabled = env.PRISMIC_TELEMETRY_ENABLED ?? (await isTelemetryEnabled());
		const sentryEnabled = env.PRISMIC_SENTRY_ENABLED ?? (telemetryEnabled && env.PROD);

		if (sentryEnabled) {
			await initSentry(host);
		}
		if (telemetryEnabled) {
			await initTracking({
				host,
				loggedIn,
				store: summary.store,
				storeReason: summary.storeReason,
			});
		}

		if (loggedIn && (sentryEnabled || telemetryEnabled)) {
			const knownUserId = getTrackedUserId();

			if (knownUserId) {
				sentrySetUser({ id: knownUserId });
			} else {
				// Unlike the summary above, this can read the keychain, so it runs once per
				// login.
				getUserProfile({ getToken, host })
					.then((profile) => {
						trackUser(profile);
						sentrySetUser({ id: profile.shortId });
					})
					.catch(() => {});
			}
		}
	}

	const isTracked = !help && command;

	try {
		if (isTracked) trackCommandStart(command);
		await router();
		if (isTracked) trackCommandEnd();
	} catch (error) {
		process.exitCode = 1;

		const message = await getErrorMessage(error).catch(() => undefined);
		// Tool errors can quote tool input, which the MCP server already logs.
		if (isTracked)
			trackCommandEnd({ error: error instanceof McpError ? error.name : (message ?? error) });

		if (KNOWN_ERRORS.some((type) => error instanceof type)) {
			console.error(message);
			if (isReported(error)) {
				await sentryCaptureError(error);
			}
		} else {
			console.error(
				"The CLI reached a bug. Report this if it keeps happening: https://github.com/prismicio/cli/issues",
			);
			await sentryCaptureError(error);
			throw error;
		}
	}

	if (help) return;
	if (!["whoami", "login"].includes(command)) {
		const guest = await getGuest();
		// A disabled one says so itself when it refuses a command.
		if (guest && guest.disablesAt > Date.now()) console.warn(formatGuest(guest));
		return;
	}
	// whoami shows the one in use in its own output.
	await printParkedGuest().catch(() => {});
}

async function initSentry(host: string): Promise<void> {
	setupSentry({
		dsn: env.PRISMIC_SENTRY_DSN,
		appName: packageJson.name,
		appVersion: packageJson.version,
		environment: env.PRISMIC_SENTRY_ENVIRONMENT,
		command: getFullCommand(),
	});
	sentrySetTag("host", host);
}

// Reports a misconfigured login, which needs a fix on Prismic's side. Its error
// holds only Auth0's error code, never a response body.
function isReported(error: unknown): boolean {
	if (error instanceof DeviceFlowError) return error.reason === "misconfigured";
	return REPORTED_KNOWN_ERRORS.some((type) => error instanceof type);
}

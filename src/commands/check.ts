import { setTimeout as sleep } from "node:timers/promises";

import { getActiveRepositoryName, getAdapter } from "../adapters";
import { getHost, getToken, onUnauthorized } from "../auth";
import {
	type CheckResult,
	classifyCaching,
	contentTexts,
	coreTexts,
	cookieHeader,
	docs,
	findToolbar,
	formatReport,
	frameBlocker,
	hasTextField,
	markDraft,
	mockSlice,
	type Section,
	showsText,
	simulatorState,
	sliceMarker,
} from "../lib/check";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import {
	createOAuthApp,
	createOAuthAuthorization,
	createRelease,
	deleteOAuthAuthorization,
	deleteRelease,
	getOAuthApps,
	getCoreDocument,
	getCoreDocumentData,
	getCoreDocumentHistory,
	getPreviews,
	getRepositoryApiAccess,
	getSimulatorUrl,
	getWebhooks,
	setRepositoryApiAccess,
	stageDocumentInRelease,
} from "../lib/prismic/client";
import { readConfig } from "../project";

const config = {
	name: "prismic check",
	description: `
		Check that a running website integrates Prismic correctly, and print what to fix.

		Run it at the end of an integration, against the site running locally: a
		production build (\`npm run build && npm start\`, a static build served by
		a file server, or the server in production mode), or a preview deployment.
		It checks pages, the toolbar, caching, previews, the slice simulator, the
		URLs registered with Prismic, and the webhook. It exits with code 1 if a
		check fails.

		It never changes published content. To check draft previews, it saves a
		copy of one page with a marker in a temporary release, and deletes the
		release afterwards. If the repository's Content API isn't open to
		releases, it opens it for the check and restores it.
	`,
	positionals: {
		url: { description: "Site URL (e.g. http://localhost:3000)", required: true },
	},
	options: {
		path: {
			type: "string",
			short: "p",
			description: "Page path to check (default: a page from the repository's routes)",
		},
		webhook: {
			type: "string",
			description:
				"Path of the site's webhook route to call with a test payload (e.g. /api/revalidate)",
		},
		"skip-draft": {
			type: "boolean",
			description: "Don't check draft previews with a temporary release",
		},
		repo: { type: "string", short: "r", description: "Repository or environment domain" },
	},
} satisfies CommandConfig;

type Fetched = { status: number; headers: Headers; body: string; error?: string };

async function get(url: URL | string, init: RequestInit = {}): Promise<Fetched> {
	try {
		const response = await fetch(url, {
			redirect: "manual",
			signal: AbortSignal.timeout(60_000),
			...init,
			headers: { "User-Agent": "prismic-check", ...init.headers },
		});
		return { status: response.status, headers: response.headers, body: await response.text() };
	} catch (error) {
		const cause =
			error instanceof Error ? ((error.cause as Error)?.message ?? error.message) : `${error}`;
		return { status: 0, headers: new Headers(), body: "", error: cause };
	}
}

/** A request that follows redirects on the site, keeping cookies. */
async function getPage(url: URL, cookie?: string): Promise<Fetched & { url: URL }> {
	let current = url;
	for (let i = 0; i < 5; i++) {
		const response = await get(current, { headers: cookie ? { Cookie: cookie } : {} });
		const location = response.headers.get("location");
		if (response.status < 300 || response.status >= 400 || !location)
			return { ...response, url: current };
		current = new URL(location, current);
	}
	return { status: 0, headers: new Headers(), body: "", error: "too many redirects", url: current };
}

const describe = (response: Fetched) =>
	response.error ? `request failed: ${response.error}` : `HTTP ${response.status}`;

const pass = (title: string, detail?: string): CheckResult => ({ status: "PASS", title, detail });
const fail = (title: string, fix: string, detail?: string): CheckResult => ({
	status: "FAIL",
	title,
	detail,
	fix,
});
const warn = (title: string, fix: string, detail?: string): CheckResult => ({
	status: "WARN",
	title,
	detail,
	fix,
});

type ContentDocument = {
	id: string;
	type: string;
	url: string | null;
	data: Record<string, unknown>;
};

export default createCommand(config, async ({ positionals, values }) => {
	const [siteArg] = positionals;
	let site: URL;
	try {
		site = new URL(siteArg);
	} catch {
		throw new CommandError(`Invalid URL: ${siteArg}`);
	}
	const repo = values.repo ?? (await getActiveRepositoryName());
	const host = await getHost();
	const api = { repo, getToken, host, onUnauthorized };
	const routes = await readConfig().then(
		(c) => c.routes ?? [],
		() => [],
	);
	const adapter = await getAdapter().catch(() => undefined);
	const sameOrigin = (url: string) => {
		try {
			return new URL(url).origin === site.origin;
		} catch {
			return false;
		}
	};

	const settings: Section = { name: "Repository settings", results: [] };
	const pages: Section = { name: "Pages", results: [] };
	const caching: Section = { name: "Caching and content updates", results: [] };
	const previews: Section = { name: "Previews", results: [] };
	const simulator: Section = { name: "Slice simulator", results: [] };
	const sections = [settings, pages, caching, previews, simulator];

	// Repository settings: the preview and simulator URLs the Page Builder opens.
	const [previewConfigs, simulatorSetting, webhooks] = await Promise.all([
		getPreviews(api).then((r) => r.results),
		getSimulatorUrl(api).then((r) => r.simulator_url),
		getWebhooks(api),
	]);
	// A URL registered for the same host on another port (like the dev server's) gives the path.
	const sameHost = (url: string) => {
		try {
			return new URL(url).hostname === site.hostname;
		} catch {
			return false;
		}
	};
	const register = docs("register-urls-with-prismic");
	const previewConfig =
		previewConfigs.find((p) => sameOrigin(p.url)) ?? previewConfigs.find((p) => sameHost(p.url));
	const previewPath = previewConfig ? new URL(previewConfig.url).pathname : "/api/preview";
	const registeredPreviews = previewConfigs.length
		? `registered: ${previewConfigs.map((p) => p.url).join(", ")}`
		: undefined;
	settings.results.push(
		!previewConfig
			? fail(
					`No preview URL is registered for ${site.origin}`,
					`run \`prismic preview add ${site.origin}/api/preview\` with your preview route's path. See ${register}.`,
					registeredPreviews,
				)
			: sameOrigin(previewConfig.url)
				? pass("A preview URL is registered for this site", previewConfig.url)
				: warn(
						`The preview URL is registered for another port: ${previewConfig.url}`,
						`fine if that's the dev server of this site; the check uses its path, ${previewPath}.`,
					),
	);
	const simulatorUrl =
		simulatorSetting && (sameOrigin(simulatorSetting) || sameHost(simulatorSetting))
			? new URL(new URL(simulatorSetting).pathname + new URL(simulatorSetting).search, site)
			: undefined;
	settings.results.push(
		!simulatorUrl
			? fail(
					`No slice simulator URL is registered for ${site.origin}`,
					`run \`prismic preview set-simulator ${site.origin}/slice-simulator\` with your simulator page's path. See ${register}.`,
					simulatorSetting ? `registered: ${simulatorSetting}` : undefined,
				)
			: sameOrigin(simulatorSetting!)
				? pass("The slice simulator URL is registered for this site", simulatorSetting)
				: warn(
						`The slice simulator URL is registered for another port: ${simulatorSetting}`,
						`fine if that's the dev server of this site; the check uses its path, ${simulatorUrl.pathname}.`,
					),
	);

	// Stop early if the site doesn't answer at all.
	const root = await get(site);
	if (root.error) {
		settings.results.push(
			fail(
				`${site.origin} doesn't answer`,
				"start the site (a production build, or the dev server), then run `prismic check` with its URL.",
				root.error,
			),
		);
		console.info(formatReport(site.href, repo, sections));
		process.exitCode = 1;
		return;
	}

	// Published documents with a URL, from the Content API.
	let documents: ContentDocument[] = [];
	let contentApiError: string | undefined;
	const cdn = `https://${repo}.cdn.${host}/api/v2`;
	const refsOf = async (accessToken?: string) => {
		const url = new URL(cdn);
		if (accessToken) url.searchParams.set("access_token", accessToken);
		const response = await get(url, { headers: { Accept: "application/json" } });
		if (response.status !== 200) throw new Error(`${cdn}: ${describe(response)}`);
		return (
			JSON.parse(response.body) as {
				refs: { ref: string; label?: string; isMasterRef?: boolean }[];
			}
		).refs;
	};
	try {
		const master = (await refsOf()).find((ref) => ref.isMasterRef)!.ref;
		const search = new URL(`${cdn}/documents/search`);
		search.searchParams.set("ref", master);
		search.searchParams.set("pageSize", "50");
		search.searchParams.set("lang", "*");
		if (routes.length) search.searchParams.set("routes", JSON.stringify(routes));
		const response = await get(search, { headers: { Accept: "application/json" } });
		if (response.status !== 200) throw new Error(`${search.pathname}: ${describe(response)}`);
		documents = (JSON.parse(response.body) as { results: ContentDocument[] }).results;
	} catch (error) {
		contentApiError = error instanceof Error ? error.message : `${error}`;
	}

	// Pages: a published document's page renders its content and the toolbar.
	const candidates = values.path
		? [{ path: values.path, document: undefined as ContentDocument | undefined }]
		: documents
				.filter((document) => document.url)
				.sort((a, b) => Number(a.url === "/") - Number(b.url === "/"))
				.slice(0, 5)
				.map((document) => ({ path: document.url!, document }));
	if (!values.path && candidates.length === 0)
		pages.results.push(
			warn(
				"No published document has a URL, so the check uses the home page",
				`add a route for each page type to \`prismic.config.json\`, publish a page, or pass \`--path\`. ${contentApiError ?? ""}`.trim(),
			),
		);
	let page: (Fetched & { url: URL }) | undefined;
	let document: ContentDocument | undefined;
	const tried: string[] = [];
	for (const candidate of candidates.length ? candidates : [{ path: "/", document: undefined }]) {
		const response = await getPage(new URL(candidate.path, site));
		tried.push(`${candidate.path}: ${describe(response)}`);
		if (response.status === 200) {
			page = response;
			document = candidate.document;
			break;
		}
	}
	if (!page) {
		pages.results.push(
			fail(
				"No page of a published document answers 200",
				"start the site and make sure each route in `prismic.config.json` has a page that fetches its document by UID. See " +
					docs("pages") +
					".",
				tried.join("; "),
			),
		);
	} else {
		pages.results.push(pass(`${page.url.pathname} answers 200`));
		if (document) {
			const texts = contentTexts(document.data);
			if (showsText(page.body, texts))
				pages.results.push(
					pass(`${page.url.pathname} shows the published content of document ${document.id}`),
				);
			else if (!texts.some((text) => text.trim().length >= 4))
				pages.results.push(
					warn(
						`Document ${document.id} has no text to look for on ${page.url.pathname}`,
						"publish a page with text, or pass `--path`.",
					),
				);
			else if (await showsOlderVersion(document.id, page.body, texts, api))
				pages.results.push(
					warn(
						`${page.url.pathname} shows an older version of document ${document.id}`,
						"expected if a cache or the build output holds the page until the webhook call or the rebuild: call the webhook route with Prismic's payload, or rebuild, then run `prismic check` again. If neither refreshes it, fix the purge or the build.",
					),
				);
			else
				pages.results.push(
					fail(
						`${page.url.pathname} doesn't show the text of document ${document.id}`,
						`render the document's fields and slices on its page. See ${docs("pages")}.`,
					),
				);
		}
		const toolbar = findToolbar(page.body);
		pages.results.push(
			toolbar === ""
				? fail(
						`${page.url.pathname} has no Prismic toolbar script`,
						`add \`<script async defer src="https://static.cdn.prismic.io/prismic.js?new=true&repo=${repo}"></script>\` to every page. See ${docs("previews")}.`,
					)
				: toolbar && toolbar !== repo
					? fail(
							`The toolbar script loads repository "${toolbar}"`,
							`use \`repo=${repo}\` in the toolbar script URL.`,
						)
					: pass(`${page.url.pathname} loads the Prismic toolbar${toolbar ? ` for ${repo}` : ""}`),
		);
		const blocked = frameBlocker(page.headers);
		pages.results.push(
			blocked
				? fail(
						`The Page Builder can't show ${page.url.pathname} in its iframe`,
						`send \`Content-Security-Policy: frame-ancestors 'self' https://*.prismic.io\` and no \`X-Frame-Options\`. See ${docs("previews")}.`,
						blocked,
					)
				: pass("Pages allow the Page Builder's iframe"),
		);

		// Caching: a second request shows how the page is served.
		const again = await getPage(page.url);
		const cache = classifyCaching(again.headers, again.body);
		const architecture = docs("choose-an-architecture");
		if (cache.devServer)
			caching.results.push(
				warn(
					"This looks like a development server, so its caching says nothing about production",
					"build the site and run it as in production (for example `npm run build && npm start`, or serve the build output), then run `prismic check` against it.",
					cache.evidence,
				),
			);
		else if (cache.kind === "cached")
			caching.results.push(
				pass("The page comes from a cache or from build output", cache.evidence),
			);
		else if (cache.kind === "shared")
			caching.results.push(
				warn(
					"A shared cache may keep the page, but no cache hit showed",
					`make sure a webhook purges that cache on publish, and that a short lifetime alone doesn't decide freshness. See ${architecture}.`,
					cache.evidence,
				),
			);
		else
			caching.results.push(
				warn(
					"The page looks rendered on each request, with no cache in front of it",
					`production must not fetch Prismic on every request: prerender pages at build time and rebuild on publish (the default), or keep them in a shared cache that a webhook purges. If a cache that headers don't show serves it, say so. See ${architecture}.`,
					cache.evidence,
				),
			);
	}

	// Webhook: Prismic tells the site, or the host's deploy hook, about publishes.
	const active = webhooks.filter(
		(webhook) => webhook.config.active && webhook.config.documentsPublished,
	);
	caching.results.push(
		active.length
			? pass(
					"A webhook is registered for publishes",
					active.map((webhook) => webhook.config.url).join(", "),
				)
			: warn(
					"No webhook is registered for publishes",
					"once deployed, register the host's deploy hook (static output) or the site's webhook route (cached server rendering): `prismic webhook create <url>`. A local site can't receive it; say so if it isn't deployed yet. See " +
						docs("caching-and-content-updates") +
						".",
				),
	);
	const webhookPaths = new Set<string>(values.webhook ? [values.webhook] : []);
	for (const webhook of active)
		if (sameOrigin(webhook.config.url)) webhookPaths.add(new URL(webhook.config.url).pathname);
	for (const path of webhookPaths) {
		const secret = active.find(
			(webhook) => sameOrigin(webhook.config.url) && new URL(webhook.config.url).pathname === path,
		)?.config.secret;
		const response = await get(new URL(path, site), {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				type: "api-update",
				domain: repo,
				apiUrl: `https://${repo}.${host}/api`,
				secret: secret ?? null,
				releases: {},
				masks: {},
				tags: {},
				experiments: {},
				documents: document ? [document.id] : [],
			}),
		});
		caching.results.push(
			response.status >= 200 && response.status < 300
				? pass(`The webhook route ${path} accepts Prismic's payload`, describe(response))
				: fail(
						`The webhook route ${path} rejects Prismic's payload`,
						`answer 2xx to \`POST ${path}\` with \`{"type": "api-update", "documents": [...]}\` and purge those documents' pages. See ${docs("caching-and-content-updates")}.`,
						`${describe(response)} ${response.body.slice(0, 200)}`.trim(),
					),
		);
	}

	// Previews: the preview route sets the cookie, and pages show drafts only with it.
	const noToken = await get(new URL(previewPath, site));
	previews.results.push(
		noToken.status >= 200 && noToken.status < 500
			? pass(`${previewPath} without a token answers without an error`, describe(noToken))
			: fail(
					`${previewPath} fails without a token`,
					`the preview route must exist and redirect to \`/\` (or answer 4xx) when \`token\` is missing or expired. See ${docs("previews")}.`,
					describe(noToken),
				),
	);
	if (values["skip-draft"]) {
		previews.results.push(
			warn("Draft previews weren't checked (--skip-draft)", "run without `--skip-draft`."),
		);
	} else if (!page || !document) {
		previews.results.push(
			warn(
				"Draft previews weren't checked: no published document's page answered",
				"fix the page checks above, then run `prismic check` again.",
			),
		);
	} else {
		previews.results.push(
			...(await checkDraft({ api, site, previewPath, page, document, refsOf })),
		);
	}

	// Slice simulator: it renders each local slice from the `state` query parameter.
	const simulatorPage = simulatorUrl ?? new URL("/slice-simulator", site);
	const empty = await get(simulatorPage);
	if (empty.status !== 200) {
		simulator.results.push(
			fail(
				`${simulatorPage.pathname} doesn't answer 200`,
				`add a slice simulator page and register it with \`prismic preview set-simulator\`. See ${docs("slice-simulator")}.`,
				describe(empty),
			),
		);
	} else {
		simulator.results.push(pass(`${simulatorPage.pathname} answers 200`));
		const blocked = frameBlocker(empty.headers);
		if (blocked)
			simulator.results.push(
				fail(
					"The Type Builder can't load the slice simulator in its iframe",
					`send \`Content-Security-Policy: frame-ancestors 'self' https://*.prismic.io\` and no \`X-Frame-Options\`. See ${docs("slice-simulator")}.`,
					blocked,
				),
			);
		const markers = /slice-simulator/.test(empty.body) && /data-slice-zone/.test(empty.body);
		// The official SDKs' simulator components add them in the browser.
		const officialSdk = ["next", "nuxt", "sveltekit"].includes(adapter?.reference.framework ?? "");
		if (markers || !officialSdk)
			simulator.results.push(
				markers
					? pass("The page has the `slice-simulator` and `data-slice-zone` markers")
					: warn(
							"The server-rendered page lacks the `slice-simulator` class or the `data-slice-zone` attribute",
							`the simulator script finds slices through them; add them unless a component adds them in the browser. See ${docs("slice-simulator")}.`,
						),
			);
		const slices = adapter ? await adapter.getSlices().catch(() => []) : [];
		if (slices.length === 0)
			simulator.results.push(
				warn(
					"No local slice models in `.prismic/slices`, so no slice was rendered",
					"run `prismic pull` to get the repository's slices.",
				),
			);
		const clientRendered = adapter?.reference.framework === "nuxt";
		for (const { model } of slices) {
			for (const variation of model.variations) {
				const url = new URL(simulatorPage);
				url.searchParams.set("state", simulatorState([mockSlice(model, variation.id)]));
				const response = await get(url);
				const name = `${model.id} (${variation.id})`;
				if (response.status !== 200) {
					simulator.results.push(
						fail(
							`Slice ${name} fails in the simulator`,
							`render the slices from \`state\` (\`lzString.decompressFromEncodedURIComponent()\`) with the slice components; empty and mock fields must not crash a slice. See ${docs("slice-simulator")}.`,
							`${describe(response)} ${response.body.replace(/\s+/g, " ").slice(0, 300)}`.trim(),
						),
					);
					continue;
				}
				const fields = { ...variation.primary, ...variation.items };
				if (!hasTextField(fields as never)) {
					simulator.results.push(pass(`Slice ${name} answers 200`, "no text field to look for"));
				} else if (response.body.includes(sliceMarker(model.id, variation.id))) {
					simulator.results.push(pass(`Slice ${name} renders in the simulator`));
				} else {
					const result = clientRendered ? warn : fail;
					simulator.results.push(
						result(
							`Slice ${name} doesn't render its content from \`state\``,
							`render the slices from the \`state\` query parameter on the server, with the same slice templates as live pages, and add a component for each slice. See ${docs("slice-simulator")}.`,
							`looked for "${sliceMarker(model.id, variation.id)}"`,
						),
					);
				}
			}
		}
	}

	console.info(formatReport(site.href, repo, sections));
	if (sections.some((section) => section.results.some((result) => result.status === "FAIL")))
		process.exitCode = 1;
});

/** Whether a page shows text from an earlier version of a document, and not from the published one. */
async function showsOlderVersion(
	id: string,
	html: string,
	published: string[],
	api: Parameters<typeof getCoreDocument>[1],
): Promise<boolean> {
	try {
		const { versions } = await getCoreDocument(id, api);
		const current = versions.find((v) => v.status === "published")?.version_id;
		if (!current) return false;
		const history = await getCoreDocumentHistory(id, current, api);
		for (const version of history.filter((v) => v.wentLive && v.id !== current).slice(0, 5)) {
			const texts = coreTexts(await getCoreDocumentData(version.id, api)).filter(
				(text) => !published.includes(text),
			);
			if (showsText(html, texts)) return true;
		}
	} catch {}
	return false;
}

async function checkDraft(args: {
	api: {
		repo: string;
		host: string;
		getToken: typeof getToken;
		onUnauthorized: typeof onUnauthorized;
	};
	site: URL;
	previewPath: string;
	page: Fetched & { url: URL };
	document: ContentDocument;
	refsOf: (accessToken?: string) => Promise<{ ref: string; label?: string }[]>;
}): Promise<CheckResult[]> {
	const { api, site, previewPath, page, document, refsOf } = args;
	const fix = docs("previews");
	const access = (await getRepositoryApiAccess(api)).repository.api_access;
	if (access === "private")
		return [
			warn(
				"Draft previews weren't checked: the repository's Content API is private",
				"check a preview by hand: open a draft from the Page Builder.",
			),
		];
	const core = await getCoreDocument(document.id, api);
	const published = core.versions.find((version) => version.status === "published");
	if (!published)
		return [
			warn(
				`Draft previews weren't checked: document ${document.id} has no published version`,
				"publish a page.",
			),
		];
	const marker = `PRISMICDRAFT${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
	const data = markDraft(await getCoreDocumentData(published.version_id, api), page.body, marker);
	if (!data)
		return [
			warn(
				`Draft previews weren't checked: ${page.url.pathname} shows none of document ${document.id}'s rich text or key text`,
				"render the document's text fields on its page, or pass `--path` for another page.",
			),
		];

	const label = `prismic check ${marker}`;
	let release: string | undefined;
	let authorization: string | undefined;
	try {
		// Release refs show only to a token with the releases scope. Reuse one, or make one for the check.
		const apps = await getOAuthApps(api);
		let accessToken = apps
			.flatMap((app) => app.wroom_auths)
			.find((auth) => auth.scope.includes("releases"))?.token;
		if (!accessToken) {
			const app =
				apps.find((app) => app.name === "prismic check") ??
				(await createOAuthApp("prismic check", api));
			const created = await createOAuthAuthorization(app.id, "master+releases", api);
			authorization = created.id;
			accessToken = created.token;
		}
		// The site reads the release's ref without a token, as it reads a preview token.
		if (access !== "open") await setRepositoryApiAccess("open", api);
		release = (await createRelease({ label }, api)).id;
		await stageDocumentInRelease(
			{
				id: document.id,
				releaseId: release,
				baseVersionId: published.version_id,
				data,
				tags: core.tags ?? [],
			},
			api,
		);
		let token = "";
		for (let i = 0; i < 60 && !token; i++) {
			token = (await refsOf(accessToken)).find((ref) => ref.label === label)?.ref ?? "";
			if (!token) await sleep(2000);
		}
		if (!token)
			return [
				warn(
					"Draft previews weren't checked: the temporary release never showed in the Content API",
					"run `prismic check` again.",
				),
			];

		// Opening the Content API to releases takes a moment to apply.
		const search = new URL(`https://${api.repo}.cdn.${api.host}/api/v2/documents/search`);
		search.searchParams.set("ref", token);
		for (let i = 1; i <= 30; i++) {
			search.searchParams.set("pageSize", `${i}`);
			if ((await get(search)).status === 200) break;
			await sleep(2000);
		}

		const results: CheckResult[] = [];
		const previewUrl = new URL(previewPath, site);
		previewUrl.searchParams.set("token", token);
		previewUrl.searchParams.set("documentId", document.id);
		const preview = await get(previewUrl);
		const location = preview.headers.get("location");
		let cookie = cookieHeader(preview.headers);
		let target: URL;
		if (
			preview.status >= 300 &&
			preview.status < 400 &&
			location &&
			/io\.prismic\.preview=/.test(cookie)
		) {
			target = new URL(location, previewUrl);
			results.push(
				pass(`${previewPath} sets the preview cookie and redirects`, `to ${target.pathname}`),
			);
		} else if (preview.status === 200) {
			// Official integrations, like Nuxt's, answer 200 and set the cookie and redirect in the
			// browser. The check can't run that script: it sets the cookie itself and opens the page.
			cookie = `io.prismic.preview=${encodeURIComponent(token)}`;
			target = page.url;
			results.push(
				warn(
					`${previewPath} answers 200 instead of redirecting`,
					`fine if the page sets the \`io.prismic.preview\` cookie and redirects in the browser, as official integrations do; the check can't run its script, so it set the cookie itself. Otherwise, set the cookie and redirect (307) on the server. See ${fix}.`,
				),
			);
		} else {
			results.push(
				fail(
					`${previewPath}?token=…&documentId=${document.id} doesn't set the preview cookie and redirect`,
					`set the \`io.prismic.preview\` cookie to \`token\` and redirect (307) to the document's URL, resolved with \`documentId\`. See ${fix}.`,
					`${describe(preview)}${location ? `, location ${location}` : ""}${cookie ? `, cookies ${cookie}` : ", no cookie"}`,
				),
			);
			return results;
		}
		const draft = await getPage(target, cookie);
		results.push(
			draft.body.includes(marker)
				? pass(`${target.pathname} shows the draft with the preview cookie`)
				: fail(
						`${target.pathname} doesn't show the draft with the preview cookie`,
						`with the \`io.prismic.preview\` cookie, fetch content with its value as the ref, uncached, and render it with the live templates. See ${fix}.`,
						describe(draft),
					),
		);
		const live = await getPage(page.url);
		results.push(
			live.body.includes(marker)
				? fail(
						`${page.url.pathname} shows the draft without the preview cookie`,
						`never cache or write previewed content as published content. See ${fix}.`,
					)
				: pass(`${page.url.pathname} doesn't show the draft without the cookie`),
		);
		return results;
	} finally {
		if (release) await deleteRelease(release, api).catch(() => undefined);
		if (authorization) await deleteOAuthAuthorization(authorization, api).catch(() => undefined);
		if (access !== "open")
			await setRepositoryApiAccess(access as "public", api).catch(() => undefined);
	}
}

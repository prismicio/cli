import { exec } from "node:child_process";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { glob } from "tinyglobby";

import { getActiveRepositoryName, getAdapter } from "../adapters";
import { getHost, getToken, onUnauthorized } from "../auth";
import {
	type CheckResult,
	cacheHeaderShape,
	classifyCaching,
	contentTexts,
	coreTexts,
	cookieHeader,
	docs,
	findToolbar,
	layoutDifference,
	pageLayout,
	pageLinks,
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
	createDraftPreviewToken,
	getCoreDocument,
	getCoreDocumentData,
	getCoreDocumentHistory,
	getPreviews,
	getSimulatorUrl,
	getWebhooks,
	saveDocumentDraft,
	setDocumentDraftStatus,
} from "../lib/prismic/client";
import { getUserEnvironments } from "../lib/prismic/environments";
import {
	clearPending,
	type Pending,
	readPending,
	savePending,
	undoMarker,
	undoOnSignal,
} from "../lib/publish-pending";
import {
	type Evidence,
	type Proof,
	proofDate,
	readProof,
	saveProof,
	staleReason,
} from "../lib/publish-proof";
import { findProjectRoot, readConfig } from "../project";

const config = {
	name: "prismic check",
	description: `
		Check that a running website integrates Prismic correctly, and print what to fix.

		Run it at the end of an integration, against the site running locally: a
		production build (\`npm run build && npm start\`, a static build served by
		a file server, or the server in production mode), or a preview deployment.
		It checks pages, the toolbar, caching, previews, the slice simulator, the
		URLs registered with Prismic, and the webhook. It ends with a verdict:
		\`NOT DONE\` and exit code 1 if a check fails; \`NOT DONE: freshness
		unproven\` and exit code 2 if nothing failed but no publish test ran,
		with the \`--publish-test\` command to run next; \`DONE\` otherwise.

		By default it never changes published content. To check draft previews,
		it saves a draft of one page with a marker, opens a preview of it the way
		the Page Builder does, and discards the draft at once; the document keeps
		an archived version.

		\`--publish-test\` also checks that published changes reach the site. It
		publishes a marker in one text of the page's document, checks that the
		page stays the same, refreshes the site (\`--rebuild\` runs your build;
		otherwise it calls the webhook route), checks that the page shows the
		change, then publishes the original content back and refreshes again.
		Side effects: two new published versions in the document's history,
		every webhook registered in Prismic (like a deploy hook) runs twice,
		and visitors of the deployed site may see the marker briefly. Use it
		on a development or test repository, or on a Prismic environment that
		isn't production (\`--repo <environment domain>\`). On a production
		repository with signs of a live site (preview URLs or webhooks that
		aren't local), it runs only with \`--allow-live-site\`, which needs the
		user's consent. It can take a few minutes: don't stop it halfway. If it
		is stopped anyway, the next \`prismic check\` on the repository puts the
		original content back.

		A passed publish test is remembered for the repository and site URL (in
		the CLI's config directory) for 30 days. Later checks count it while the
		routes, how the page is served, its caching headers, and the webhooks
		stay the same.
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
		"publish-test": {
			type: "boolean",
			description:
				"Publish a marker change to the page's document, check the page refreshes, then publish the original back",
		},
		rebuild: {
			type: "string",
			description:
				'With --publish-test: the command that rebuilds the site (static output), like "make build"',
		},
		"allow-live-site": {
			type: "boolean",
			description:
				"With --publish-test: run it even if the production repository shows signs of a live site. Only with the user's consent",
		},
		"skip-draft": {
			type: "boolean",
			description: "Don't check draft previews with a temporary release",
		},
		repo: { type: "string", short: "r", description: "Repository or environment domain" },
	},
} satisfies CommandConfig;

type Fetched = { status: number; headers: Headers; body: string; error?: string };

/** Agent tools stop commands after a timeout; a publish test stopped halfway leaves its marker. */
const TIMEOUT_HINT =
	"It can take a few minutes, plus two rebuilds: give the command a timeout of at least 10 minutes, or run it in the background and wait for it, and don't stop it halfway.";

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
	const active = webhooks.filter(
		(webhook) => webhook.config.active && webhook.config.documentsPublished,
	);
	const local = (url: string) => {
		try {
			return /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$|\.localhost$/.test(
				new URL(url).hostname,
			);
		} catch {
			return true;
		}
	};
	const liveSigns = [
		...previewConfigs.filter((p) => !local(p.url)).map((p) => `preview URL ${p.url}`),
		...active.filter((w) => !local(w.config.url)).map((w) => `webhook ${w.config.url}`),
	];
	// Environments: a publish test on one that isn't production can't reach the live site.
	const environments = liveSigns.length ? await getUserEnvironments(api).catch(() => []) : [];
	const environment = environments.find((e) => e.domain === repo);
	const otherEnvironments = environments.filter((e) => e.domain !== repo && e.kind !== "prod");
	const liveRisk = liveSigns.length > 0 && (environment?.kind ?? "prod") === "prod";
	const remembered = await readProof(repo, site.href).catch(() => undefined);
	let evidence: Evidence | undefined;
	let reuse: Proof | undefined;
	let staleWhy: string | undefined;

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

	// A publish test or draft check that was killed before it put the original content back.
	for (const pending of await readPending(repo).catch(() => [] as Pending[])) {
		const undone = await undoMarker(pending, api).catch(() => "error" as const);
		if (undone === "error") {
			caching.results.push(
				warn(
					`An interrupted check left the marker ${pending.marker} in document ${pending.id}, and the check couldn't put the original back`,
					"run `prismic check` again, or restore the document's earlier version from its history in the Page Builder.",
				),
			);
			continue;
		}
		await clearPending(pending.marker).catch(() => undefined);
		if (undone === "republished") {
			await waitForPublished(cdn, pending.id, (body) => !body.includes(pending.marker));
			caching.results.push(
				warn(
					`An interrupted publish test left the marker ${pending.marker} published in document ${pending.id}; the check published the original content back`,
					`rebuild the site or call its webhook route so it shows the original, then run \`prismic check\` again. ${TIMEOUT_HINT}`,
				),
			);
		} else if (undone === "discarded")
			caching.results.push(
				warn(
					`An interrupted check left a draft with the marker ${pending.marker} in document ${pending.id}; the check discarded it`,
					`nothing to fix on the site. ${TIMEOUT_HINT}`,
				),
			);
	}
	try {
		const root = await get(cdn, { headers: { Accept: "application/json" } });
		if (root.status !== 200) throw new Error(`${cdn}: ${describe(root)}`);
		const { refs } = JSON.parse(root.body) as { refs: { ref: string; isMasterRef?: boolean }[] };
		const master = refs.find((ref) => ref.isMasterRef)!.ref;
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
	let perRequest: CheckResult | undefined;
	let builtFile: string | undefined;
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
		// Only the pages Prismic frames need to allow it: previews (checked with the cookie below),
		// the preview route, and the simulator. A site may keep blocking frames elsewhere.
		const blocked = frameBlocker(page.headers);
		pages.results.push(
			blocked
				? warn(
						`${page.url.pathname} can't be framed without the preview cookie`,
						`fine if only the pages Prismic frames allow it: previewed pages, the preview route, and the slice simulator. The draft preview check below fails if the previewed page can't be framed. Otherwise, send \`Content-Security-Policy: frame-ancestors 'self' https://*.prismic.io\` and no \`X-Frame-Options\` on them. See ${docs("previews")}.`,
						blocked,
					)
				: pass("Pages allow the Page Builder's iframe"),
		);

		// Layout: in an existing project, Prismic pages use the site's layout, like its other pages.
		const layout = await layoutResult({
			page,
			site,
			root,
			skip: [
				...documents.map((d) => d.url ?? ""),
				previewPath,
				simulatorUrl?.pathname ?? "/slice-simulator",
			],
		});
		if (layout) pages.results.push(layout);

		// Caching: a second request shows how the page is served.
		const again = await getPage(page.url);
		const cache = classifyCaching(again.headers, again.body);
		const architecture = docs("choose-an-architecture");
		if (!cache.devServer) builtFile = await buildOutputFile(again.url.pathname, again.body);
		evidence = {
			routes: JSON.stringify(routes),
			served: cache.devServer
				? "dev-server"
				: builtFile || cache.kind === "cached"
					? "stored"
					: "per-request",
			webhooks: active.map((webhook) => webhook.config.url).sort(),
			headers: cacheHeaderShape(again.headers),
		};
		staleWhy = remembered && staleReason(remembered, evidence);
		reuse = remembered && !staleWhy ? remembered : undefined;
		if (cache.devServer)
			caching.results.push(
				warn(
					"This looks like a development server, so its caching says nothing about production",
					"build the site and run it as in production (for example `npm run build && npm start`, or serve the build output), then run `prismic check` against it.",
					cache.evidence,
				),
			);
		else if (builtFile)
			caching.results.push(pass("The page comes from build output", `same HTML as ${builtFile}`));
		else if (cache.kind === "cached")
			caching.results.push(
				pass("The page comes from a cache or from build output", cache.evidence),
			);
		// Neither an HTML file of the build output nor a cache: every request runs the server. A
		// publish test can't change this: a server that renders a build-time snapshot on each
		// request passes it, but a CDN can't serve it.
		else {
			perRequest = fail(
				"The page is rendered on each request: it isn't an HTML file of the build output, and no cache says it served it",
				`use one of the two architectures. Static output: write each page as an HTML file in the build output folder and serve that file as is (a CDN or a static file server can; a server that serves the prerendered files, like a Node adapter or a Go file server, passes too). Cached server rendering: keep rendered pages in a shared cache that the webhook purges per document, and have the cache say so on each response (\`X-Cache: HIT\` or \`MISS\`, or a \`Cache-Status\` header). A server that renders each request from a build-time snapshot (a JSON file, a database, an archive) is neither: every request still runs the app server, and a publish test doesn't change this result. A \`Cache-Control\` lifetime (like \`max-age=60\`) doesn't count either. See ${architecture}.`,
				cache.evidence,
			);
			caching.results.push(perRequest);
		}
	}

	// Webhook: Prismic tells the site, or the host's deploy hook, about publishes.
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
	const callWebhook = (path: string) =>
		get(new URL(path, site), {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				type: "api-update",
				domain: repo,
				apiUrl: `https://${repo}.${host}/api`,
				secret:
					active.find(
						(webhook) =>
							sameOrigin(webhook.config.url) && new URL(webhook.config.url).pathname === path,
					)?.config.secret ?? null,
				releases: {},
				masks: {},
				tags: {},
				experiments: {},
				documents: document ? [document.id] : [],
			}),
		});
	for (const path of webhookPaths) {
		const response = await callWebhook(path);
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
			...(await checkDraft({
				api,
				site,
				previewPath,
				previewId: previewConfig?.id,
				page,
				document,
			})),
		);
	}

	// Publish test: a published change must wait for the webhook or the rebuild, then show.
	let proven = false;
	let proof: string | undefined;
	if (values["publish-test"] && liveRisk && !values["allow-live-site"]) {
		caching.results.push(
			warn(
				"The publish test didn't run: this production repository may have a live site",
				"see the next step below.",
				liveSigns.join(", "),
			),
		);
	} else if (values["publish-test"]) {
		const rebuild = values.rebuild;
		const refresh = async (): Promise<string | undefined> => {
			if (rebuild) {
				const error = await promisify(exec)(rebuild, { timeout: 15 * 60_000 }).then(
					() => undefined,
					(error: Error & { stderr?: string }) => `${error.message} ${error.stderr ?? ""}`.trim(),
				);
				return error && `\`${rebuild}\` failed: ${error.slice(0, 300)}`;
			}
			if (webhookPaths.size === 0) return "no `--rebuild` command and no webhook route to call";
			for (const path of webhookPaths) {
				const response = await callWebhook(path);
				if (response.status < 200 || response.status >= 300)
					return `the webhook route ${path} answered ${describe(response)}`;
			}
		};
		const how = rebuild ? `\`${rebuild}\`` : `a call to ${[...webhookPaths].join(", ")}`;
		if (!page || !document)
			caching.results.push(
				warn(
					"The publish test didn't run: no published document's page answered",
					"fix the page checks above, then run `prismic check --publish-test` again.",
				),
			);
		else {
			const results = await checkPublish({ api, cdn, page, document, refresh, how });
			caching.results.push(...results);
			proven = results.every((result) => result.status === "PASS");
			const ran = results.some((result) => !/didn't run|couldn't refresh/.test(result.title));
			if (proven && evidence) {
				const date = new Date().toISOString();
				await saveProof(repo, site.href, { date, how, path: page.url.pathname, evidence }).catch(
					() => undefined,
				);
				proof = `the publish test of this run (${how})`;
			} else if (ran) await saveProof(repo, site.href, undefined).catch(() => undefined);
		}
	} else if (remembered && staleWhy) {
		caching.results.push(
			warn(
				`An earlier publish test passed on ${proofDate(remembered)}, but it no longer counts: ${staleWhy}`,
				"run the publish test again (the next step below says how).",
			),
		);
	} else if (reuse) {
		proven = true;
		proof = `the publish test on ${proofDate(reuse)} (${reuse.how}, page ${reuse.path})`;
		caching.results.push(
			pass(
				`Freshness proven by the publish test on ${proofDate(reuse)}`,
				`${reuse.how}, page ${reuse.path}; the routes, how the page is served, its caching headers, and the publish webhooks are unchanged since. Run \`--publish-test\` again after changing how pages are fetched, cached, or rebuilt`,
			),
		);
	}

	// A page rendered on each request that still waited for the refresh renders stored data: a snapshot.
	if (perRequest && proven)
		perRequest.title =
			"The page is rendered on each request from a snapshot: the publish test shows stored data, but no HTML file of the build output and no cache serves it";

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
		const official = await officialSimulator(simulatorPage, empty.body);
		simulator.results.push(
			official
				? pass(
						"The page runs an official SDK's slice simulator component",
						`found in ${official}; where it renders slices in the browser, the check can't run it and checks only that each slice answers 200`,
					)
				: markers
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
				} else if (official) {
					simulator.results.push(
						pass(`Slice ${name} answers 200`, "the official component renders it in the browser"),
					);
				} else {
					simulator.results.push(
						fail(
							`Slice ${name} doesn't render its content from \`state\``,
							`render the slices from the \`state\` query parameter on the server, with the same slice templates as live pages, and add a component for each slice. See ${docs("slice-simulator")}.`,
							`looked for "${sliceMarker(model.id, variation.id)}"`,
						),
					);
				}
			}
		}
	}

	const command = [
		`npx prismic check ${site.href}`,
		values.path && `--path ${values.path}`,
		values.repo && `--repo ${values.repo}`,
		"--publish-test",
	]
		.filter(Boolean)
		.join(" ");
	const refreshOption = values.rebuild
		? `--rebuild "${values.rebuild}"`
		: builtFile || webhookPaths.size === 0
			? '--rebuild "<the command that rebuilds the build output>"'
			: `--webhook ${[...webhookPaths][0]}`;
	const staticHint =
		builtFile || webhookPaths.size === 0
			? " (static output; with cached server rendering, use `--webhook <path of your webhook route>` instead)"
			: "";
	const what = `It publishes a marker change to one document, checks that the page changes only after the rebuild or webhook call, then publishes the original back. ${TIMEOUT_HINT}`;
	const environmentList = otherEnvironments.map((e) => `\`${e.domain}\` (${e.kind})`).join(", ");
	const nextStep = proven
		? undefined
		: liveRisk
			? `don't run the publish test on this repository yourself: it is the production repository and may have a live site (${liveSigns.join(", ")}), whose visitors would see the marker. ${
					otherEnvironments.length
						? `Run it against a Prismic environment instead: this repository has ${environmentList}. Run a copy of the site that reads that environment (\`prismic env set <domain>\` says how), then \`npx prismic check <its URL> --repo <domain> --publish-test\` with \`--rebuild\` or \`--webhook\`.`
						: "Run it against a Prismic environment that isn't production if the repository has one (`prismic env list`), with `--repo <environment domain>`."
				} Or ask the user first, and add \`--allow-live-site\` only with their consent. Until then, don't finish as done: end your final message with the line \`NOT DONE: freshness unproven\`, say how the code refreshes pages on publish, and ask the user one question: may you run the publish test on this repository (visitors may see a marker for about a minute), or which Prismic environment should you use instead?`
			: `run \`${command} ${refreshOption}\`${staticHint}. ${what} ${
					liveSigns.length
						? `This is the \`${environment?.name ?? repo}\` environment (${environment?.kind}), not production, so the publish test is safe to run here.`
						: "This repository shows no sign of a live site (its preview URLs are local, and no webhook goes elsewhere), so the publish test is safe to run here."
				}`;
	console.info(formatReport(site.href, repo, sections, nextStep, proof));
	if (sections.some((section) => section.results.some((result) => result.status === "FAIL")))
		process.exitCode = 1;
	else if (nextStep) process.exitCode = 2;
});

/** Whether a page shows text from an earlier version of a document, and not from the published one. */
/**
 * Compares the Prismic page's layout with an existing page that isn't from Prismic: the home page,
 * or a page it links to. Nothing to compare in a site made only of Prismic pages.
 */
async function layoutResult(args: {
	page: Fetched & { url: URL };
	site: URL;
	root: Fetched;
	skip: string[];
}): Promise<CheckResult | undefined> {
	const { page, site, root } = args;
	const trim = (path: string) => path.replace(/(.)\/$/, "$1");
	const skip = new Set([...args.skip, page.url.pathname].filter(Boolean).map(trim));
	const prismic = (path: string) =>
		skip.has(trim(path)) ||
		/^\/(api|_)|preview|simulator|^\/(admin|rails|static|assets)\//i.test(path);
	const candidates = ["/", ...pageLinks(root.body, site), ...pageLinks(page.body, site)].filter(
		(path, i, all) => all.indexOf(path) === i && !prismic(path),
	);
	for (const path of candidates.slice(0, 4)) {
		const reference = await getPage(new URL(path, site));
		if (reference.status !== 200 || !/<body\b/i.test(reference.body)) continue;
		if (prismic(reference.url.pathname)) continue;
		const difference = layoutDifference(
			pageLayout(page.body, page.url),
			pageLayout(reference.body, reference.url),
		);
		return difference
			? warn(
					`${page.url.pathname} doesn't look like it uses the layout of ${reference.url.pathname}, an existing page`,
					`render Prismic pages with the site's existing layout (its head, header, and footer), as its other pages do. If the difference is on purpose, say why in your final message. See ${docs("existing-projects")}.`,
					difference,
				)
			: pass(`${page.url.pathname} uses the same layout as ${reference.url.pathname}`);
	}
	return undefined;
}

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

type Api = {
	repo: string;
	host: string;
	getToken: typeof getToken;
	onUnauthorized: typeof onUnauthorized;
};

/** The document's published version and a copy of its data with a marker in a text the page shows. */
async function markedCopy(document: ContentDocument, page: Fetched & { url: URL }, api: Api) {
	const core = await getCoreDocument(document.id, api);
	const published = core.versions.find((version) => version.status === "published");
	if (!published) return { problem: `document ${document.id} has no published version` };
	if (core.versions.some((version) => version.status === "unclassified"))
		return {
			problem: `document ${document.id} has unpublished changes, which the check won't overwrite`,
		};
	const original = await getCoreDocumentData(published.version_id, api);
	const marker = `PRISMICCHECK${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
	const data = markDraft(original, page.body, marker);
	if (!data)
		return {
			problem: `${page.url.pathname} shows none of document ${document.id}'s rich text or key text`,
		};
	return { published: published.version_id, original, data, marker, tags: core.tags ?? [] };
}

async function checkDraft(args: {
	api: Api;
	site: URL;
	previewPath: string;
	previewId: string | undefined;
	page: Fetched & { url: URL };
	document: ContentDocument;
}): Promise<CheckResult[]> {
	const { api, site, previewPath, previewId, page, document } = args;
	if (!previewId)
		return [
			warn(
				"Draft previews weren't checked: no preview URL is registered",
				"register the preview route (see Repository settings), then run `prismic check` again.",
			),
		];
	const copy = await markedCopy(document, page, api);
	if ("problem" in copy)
		return [
			warn(
				`Draft previews weren't checked: ${copy.problem}`,
				"pass `--path` for another page, or check a preview by hand from the Page Builder.",
			),
		];
	const { published, data, marker, tags } = copy;
	const pending: Pending = {
		repo: api.repo,
		id: document.id,
		original: published,
		marker,
		date: new Date().toISOString(),
	};
	await savePending(pending).catch(() => undefined);
	const stopGuard = undoOnSignal(pending, api);

	// A preview token for a draft with the marker, as the Page Builder's preview button makes one.
	// The draft is discarded at the end, so the document keeps only an archived version.
	try {
		let token: string;
		try {
			await saveDocumentDraft({ id: document.id, baseVersionId: published, data, tags }, api);
			const draft = (await getCoreDocument(document.id, api)).versions.find(
				(version) => version.status === "unclassified",
			);
			token = await createDraftPreviewToken(
				{ previewId, documentId: document.id, versionId: draft?.version_id ?? published },
				api,
			);
		} catch (error) {
			return [
				warn(
					`Draft previews weren't checked: ${error instanceof Error ? error.message : error}`,
					"run `prismic check` again, or check a preview by hand from the Page Builder.",
				),
			];
		}
		return await previewResults({ site, previewPath, page, document, token, marker });
	} finally {
		const archived = await setDocumentDraftStatus(document.id, "archived", api).then(
			() => true,
			() => false,
		);
		if (archived) await clearPending(marker).catch(() => undefined);
		stopGuard();
	}
}

async function previewResults(args: {
	site: URL;
	previewPath: string;
	page: Fetched & { url: URL };
	document: ContentDocument;
	token: string;
	marker: string;
}): Promise<CheckResult[]> {
	const { site, previewPath, page, document, token, marker } = args;
	const fix = docs("previews");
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
	const blocked = draft.status === 200 ? frameBlocker(draft.headers) : undefined;
	if (blocked)
		results.push(
			fail(
				`The Page Builder can't show the preview of ${target.pathname} in its iframe`,
				`send \`Content-Security-Policy: frame-ancestors 'self' https://*.prismic.io\` and no \`X-Frame-Options\` on previewed pages, the preview route, and the slice simulator. See ${fix}.`,
				blocked,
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
}

/** The text of a document's published version in the Content API, once it changed. */
async function waitForPublished(
	cdn: string,
	id: string,
	shows: (body: string) => boolean,
): Promise<boolean> {
	for (let i = 0; i < 45; i++) {
		const root = await get(cdn, { headers: { Accept: "application/json" } });
		const master =
			root.status === 200 &&
			(JSON.parse(root.body) as { refs: { ref: string; isMasterRef?: boolean }[] }).refs.find(
				(ref) => ref.isMasterRef,
			)?.ref;
		if (master) {
			const search = new URL(`${cdn}/documents/search`);
			search.searchParams.set("ref", master);
			search.searchParams.set("q", `[[at(document.id,"${id}")]]`);
			search.searchParams.set("lang", "*");
			if (shows((await get(search)).body)) return true;
		}
		await sleep(2000);
	}
	return false;
}

/** Whether a page comes to show a text (or stops showing it), retried for a while after a refresh. */
async function waitForPage(
	url: URL,
	text: string,
	shown: boolean,
	tries: number,
): Promise<boolean> {
	for (let i = 0; i < tries; i++) {
		if ((await getPage(url)).body.includes(text) === shown) return true;
		await sleep(2000);
	}
	return false;
}

async function publish(
	document: ContentDocument,
	baseVersionId: string,
	data: Record<string, unknown>,
	tags: string[],
	api: Api,
): Promise<void> {
	await saveDocumentDraft({ id: document.id, baseVersionId, data, tags }, api);
	await setDocumentDraftStatus(document.id, "published", api);
}

async function checkPublish(args: {
	api: Api;
	cdn: string;
	page: Fetched & { url: URL };
	document: ContentDocument;
	refresh: () => Promise<string | undefined>;
	how: string;
}): Promise<CheckResult[]> {
	const { api, cdn, page, document, refresh, how } = args;
	const architecture = docs("choose-an-architecture");
	const copy = await markedCopy(document, page, api);
	if ("problem" in copy)
		return [
			warn(`The publish test didn't run: ${copy.problem}`, "pass `--path` for another page."),
		];
	const { published, original, data, marker, tags } = copy;
	const path = page.url.pathname;
	const results: CheckResult[] = [];
	const pending: Pending = {
		repo: api.repo,
		id: document.id,
		original: published,
		marker,
		date: new Date().toISOString(),
	};
	await savePending(pending).catch(() => undefined);
	const stopGuard = undoOnSignal(pending, api);
	try {
		await publish(document, published, data, tags, api);
		if (!(await waitForPublished(cdn, document.id, (body) => body.includes(marker))))
			return [
				warn(
					"The publish test didn't run: the published change never showed in the Content API",
					"run `prismic check --publish-test` again.",
				),
			];
		// Watch for a while: a cache lifetime that runs out before the refresh shows here.
		const early = await waitForPage(page.url, marker, true, 10);
		results.push(
			early
				? fail(
						`${path} showed a publish before any webhook call or rebuild`,
						`the page is rendered from Prismic on each request, or kept in a cache with a short lifetime and no purge. Serve it from build output and rebuild on publish (the default), or from a shared cache that the webhook purges. See ${architecture}.`,
					)
				: pass(`${path} stays the same for 20 s after a publish`),
		);
		const problem = await refresh();
		if (problem) {
			results.push(
				warn(
					`The publish test couldn't refresh the site: ${problem}`,
					`pass \`--rebuild "<build command>"\` (static output) or \`--webhook <path>\` (cached server rendering).`,
				),
			);
		} else {
			const refreshed = Date.now();
			const shown = await waitForPage(page.url, marker, true, 45);
			const seconds = Math.round((Date.now() - refreshed) / 1000);
			results.push(
				shown && seconds <= 20
					? pass(`${path} shows the publish after ${how}`)
					: shown
						? fail(
								`${path} showed the publish only ${seconds} s after ${how}`,
								`that looks like a cache lifetime running out, not the refresh. The rebuild or the webhook route must refresh the page at once: purge the pages of the IDs in \`documents\`, or rebuild the output the server serves. See ${docs("caching-and-content-updates")}.`,
							)
						: fail(
								`${path} doesn't show the publish after ${how}`,
								`with static output, the build must fetch published content (the master ref, not a cached copy); with cached server rendering, the webhook route must purge the pages of the IDs in \`documents\`. See ${docs("caching-and-content-updates")}.`,
							),
			);
		}
	} finally {
		const current = (await getCoreDocument(document.id, api)).versions.find(
			(version) => version.status === "published",
		)?.version_id;
		let restored = true;
		if (current && current !== published) {
			restored = await publish(document, current, original, tags, api).then(
				() => true,
				() => false,
			);
			await waitForPublished(cdn, document.id, (body) => !body.includes(marker));
			const problem = await refresh();
			if (!(await waitForPage(page.url, marker, false, problem ? 1 : 30)))
				results.push(
					warn(
						`The publish test published the original content back, but ${path} still shows the marker ${marker}`,
						"rebuild the site, or call its webhook route, to refresh it.",
					),
				);
		}
		if (restored) await clearPending(marker).catch(() => undefined);
		stopGuard();
	}
	return results;
}

/** The project's HTML file that a page was served from, if the page is a file of the build output. */
async function buildOutputFile(pathname: string, body: string): Promise<string | undefined> {
	const path = decodeURIComponent(pathname).replace(/^\/+|\/+$/g, "");
	const names = path ? [`${path}/index.html`, `${path}.html`] : ["index.html"];
	const root = await findProjectRoot().catch(() => undefined);
	if (!root) return;
	const files = await glob(
		names.map((name) => `**/${name}`),
		{ cwd: root, dot: true, ignore: ["**/node_modules/**", "**/.git/**", "**/vendor/**"], deep: 8 },
	);
	const normalize = (html: string) => html.replace(/\s+/g, " ").trim();
	for (const file of files) {
		const html = await readFile(new URL(file, root), "utf8").catch(() => "");
		if (html && normalize(html) === normalize(body)) return file;
	}
}

/**
 * The script with an official SDK's `<SliceSimulator>` component (Next.js, Nuxt, SvelteKit, React,
 * Vue, Svelte), if the simulator page loads one. These components render slices in the browser,
 * so the server-rendered page can't show them. Their bundles keep the simulator kit's messages and
 * the components' `simulator-slices` listener key; a hand-written simulator script has no such key.
 */
async function officialSimulator(page: URL, html: string): Promise<string | undefined> {
	const official = (code: string) =>
		code.includes("simulator-slices") && /slice-simulator--root|ChannelReceiver/.test(code);
	if (official(html)) return page.pathname;
	const sources = [
		...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g),
		...html.matchAll(/<link\b[^>]*\srel="modulepreload"[^>]*>/g),
	].flatMap((match) => {
		const src = match[1] ?? match[0].match(/\shref="([^"]+)"/)?.[1];
		const url = src ? new URL(src.replace(/&amp;/g, "&"), page) : undefined;
		return url && url.origin === page.origin ? [url.href] : [];
	});
	for (const src of [...new Set(sources)].slice(0, 40)) {
		const script = await get(src);
		if (script.status === 200 && official(script.body)) return new URL(src).pathname;
	}
}

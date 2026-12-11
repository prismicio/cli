import type { DynamicWidgetModel, SharedSliceModel } from "@prismicio/types-internal";
import lzString from "lz-string";

// Helpers for `prismic check`: they build requests and read responses, without network access.

export type Status = "PASS" | "FAIL" | "WARN";
export type CheckResult = { status: Status; title: string; detail?: string; fix?: string };
export type Section = { name: string; results: CheckResult[] };

const DOCS = "prismic docs view integrate";
export const docs = (anchor: string): string => `\`${DOCS}#${anchor}\``;

/**
 * The report, ending with a verdict. `nextStep` is set when nothing failed but no publish test
 * proved that published changes reach the site; `proof` names the publish test that did.
 */
export function formatReport(
	siteUrl: string,
	repo: string,
	sections: Section[],
	nextStep?: string,
	proof?: string,
): string {
	const all = sections.flatMap((section) => section.results);
	const count = (status: Status) => all.filter((result) => result.status === status).length;
	const lines = [`# prismic check ${siteUrl}`, "", `Repository: \`${repo}\``, ""];
	for (const section of sections) {
		if (section.results.length === 0) continue;
		lines.push(`## ${section.name}`, "");
		for (const result of section.results) {
			lines.push(
				`- ${result.status}: ${result.title}${result.detail ? ` (${result.detail})` : ""}`,
			);
			if (result.fix && result.status !== "PASS") lines.push(`  Fix: ${result.fix}`);
		}
		lines.push("");
	}
	const failed = count("FAIL");
	const warned = count("WARN");
	lines.push(`Result: ${failed} failed, ${warned} warnings, ${count("PASS")} passed.`);
	if (failed)
		lines.push(
			`NOT DONE: ${failed} failed. Fix every FAIL, then run \`prismic check\` again. Don't finish with a failing check.`,
		);
	else if (nextStep)
		lines.push(
			"NOT DONE: freshness unproven. No check without a publish can show that the site serves pages from build output or a cache and refreshes them on publish; cache headers don't count.",
			`Next step: ${nextStep}`,
		);
	else
		lines.push(
			warned
				? "DONE, with warnings: for each WARN, fix it or say in your final message why it doesn't apply."
				: "DONE: all checks passed.",
			...(proof ? [`Freshness proven by ${proof}.`] : []),
		);
	return lines.join("\n");
}

// --- Slice simulator ---

const MOCK_IMAGE =
	"https://images.prismic.io/slice-machine/621a5ec4-0387-4bc5-9860-2dd46cbc07cd_default_ss.png?auto=compress,format";

/** The text a mock slice shows, so a check can find it in the rendered page. */
export const sliceMarker = (sliceId: string, variationId: string): string =>
	`PRISMICCHECK ${sliceId} ${variationId}`;

function mockField(widget: DynamicWidgetModel, text: string): unknown {
	const config = ("config" in widget ? widget.config : undefined) as
		| Record<string, unknown>
		| undefined;
	switch (widget.type) {
		case "StructuredText": {
			const blocks = `${config?.single ?? config?.multi ?? "paragraph"}`.split(",");
			const type =
				blocks.find((block) => /^(paragraph|heading\d|preformatted)$/.test(block)) ?? "paragraph";
			return [{ type, text, spans: [], direction: "ltr" }];
		}
		case "Text":
			return text;
		case "Number":
			return 42;
		case "Boolean":
			return config?.default_value ?? true;
		case "Color":
			return "#336699";
		case "Date":
			return "2026-01-15";
		case "Timestamp":
			return "2026-01-15T10:00:00+0000";
		case "Select":
			return (config?.default_value as string) ?? (config?.options as string[] | undefined)?.[0];
		case "Image":
			return {
				id: "prismic-check",
				url: MOCK_IMAGE,
				alt: text,
				copyright: null,
				dimensions: { width: 1200, height: 800 },
				edit: { x: 0, y: 0, zoom: 1, background: "transparent" },
			};
		case "Link": {
			if (config?.select === "document") return { link_type: "Document" };
			if (config?.select === "media") return { link_type: "Media" };
			const link = { link_type: "Web", url: "https://prismic.io", text };
			return config?.repeat ? [link] : link;
		}
		case "Embed":
			return {};
		case "GeoPoint":
			return { latitude: 48.8566, longitude: 2.3522 };
		case "Group": {
			const fields = (config?.fields ?? {}) as Record<string, DynamicWidgetModel>;
			return [mockFields(fields, text)];
		}
		case "Table":
			return {
				body: [
					{
						key: "row",
						type: "tableRow",
						cells: [
							{ key: "cell", type: "tableCell", content: [{ type: "paragraph", text, spans: [] }] },
						],
					},
				],
			};
		default:
			return null;
	}
}

function mockFields(fields: Record<string, DynamicWidgetModel>, text: string) {
	return Object.fromEntries(
		Object.entries(fields).map(([id, widget]) => [id, mockField(widget, text)]),
	);
}

/** Whether a set of fields shows text a check can find. */
export function hasTextField(fields: Record<string, DynamicWidgetModel> = {}): boolean {
	return Object.values(fields).some((widget) =>
		widget.type === "Group"
			? hasTextField((widget.config?.fields ?? {}) as Record<string, DynamicWidgetModel>)
			: widget.type === "StructuredText" || widget.type === "Text",
	);
}

/** A slice as the slice simulator receives it, with mock content in every field. */
export function mockSlice(model: SharedSliceModel, variationId: string): Record<string, unknown> {
	const variation = model.variations.find((v) => v.id === variationId) ?? model.variations[0]!;
	const text = sliceMarker(model.id, variation.id);
	return {
		id: `${model.id}$prismic-check`,
		slice_type: model.id,
		slice_label: null,
		variation: variation.id,
		version: variation.version ?? "initial",
		primary: mockFields((variation.primary ?? {}) as Record<string, DynamicWidgetModel>, text),
		items:
			variation.items && Object.keys(variation.items).length
				? [mockFields(variation.items as Record<string, DynamicWidgetModel>, text)]
				: [],
	};
}

/** The `state` query parameter, as the Prismic SDKs write it. */
export const simulatorState = (slices: unknown[]): string =>
	lzString.compressToEncodedURIComponent(JSON.stringify(slices));

// --- Pages ---

/** The `repo` of the Prismic toolbar script in a page, `""` without one, or `undefined` if it has no `repo`. */
export function findToolbar(html: string): string | undefined | "" {
	const index = html.search(/static\.cdn\.prismic\.io\/prismic(?:\.min)?\.js/);
	if (index === -1) return "";
	const after = html.slice(index, index + 300);
	return after.match(/repo=([\w-]+)/)?.[1];
}

/** Why Prismic can't load a response in an iframe, if it can't. */
export function frameBlocker(headers: Headers): string | undefined {
	const xfo = headers.get("x-frame-options");
	if (xfo && /deny|sameorigin/i.test(xfo)) return `X-Frame-Options: ${xfo}`;
	const csp = headers.get("content-security-policy") ?? "";
	const ancestors = csp.match(/frame-ancestors([^;]*)/i)?.[1]?.trim();
	if (ancestors !== undefined && !/prismic\.io|\*(?!\.)/.test(ancestors))
		return `Content-Security-Policy: frame-ancestors ${ancestors}`;
	return undefined;
}

/** What a page takes from its layout: stylesheets, and the header and footer's opening tags. */
export type Layout = { stylesheets: string[]; landmarks: Record<string, string> };

const LANDMARKS: Record<string, RegExp> = {
	header: /<header\b[^>]*>|<[a-z][\w-]*\b[^>]*\brole=["']?banner\b[^>]*>/i,
	footer: /<footer\b[^>]*>|<[a-z][\w-]*\b[^>]*\brole=["']?contentinfo\b[^>]*>/i,
};

/** The layout of a page, from its HTML. Scripts and comments don't count. */
export function pageLayout(html: string, base: URL): Layout {
	const markup = html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<(script|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, "");
	const stylesheets = new Set<string>();
	for (const [tag] of markup.matchAll(/<link\b[^>]*>/gi)) {
		if (!/\brel=["']?[^"'>]*\bstylesheet\b/i.test(tag)) continue;
		const href = tag.match(/\bhref=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
		const value = href?.[1] ?? href?.[2] ?? href?.[3];
		if (!value) continue;
		try {
			const url = new URL(value.replace(/&amp;/g, "&"), base);
			stylesheets.add(url.origin === base.origin ? url.pathname : `${url.origin}${url.pathname}`);
		} catch {
			continue;
		}
	}
	const landmarks: Record<string, string> = {};
	for (const [name, pattern] of Object.entries(LANDMARKS)) {
		const tag = markup.match(pattern)?.[0];
		if (tag) landmarks[name] = tag.replace(/\s+/g, " ");
	}
	return { stylesheets: [...stylesheets].sort(), landmarks };
}

/**
 * How a Prismic page's layout clearly differs from an existing page's, or `undefined`. Only clear
 * signs count: the existing page's header or footer is missing, or the pages share no stylesheet
 * and their headers and footers differ too. Per-page stylesheets alone (like Astro's) don't count.
 */
export function layoutDifference(page: Layout, reference: Layout): string | undefined {
	const missing = Object.keys(reference.landmarks).filter((name) => !page.landmarks[name]);
	if (missing.length)
		return `no ${missing.map((name) => `<${name}>`).join(" or ")} like the existing page's`;
	const shared = page.stylesheets.filter((href) => reference.stylesheets.includes(href));
	const names = Object.keys(reference.landmarks);
	const sameTags = names.some((name) => page.landmarks[name] === reference.landmarks[name]);
	if (reference.stylesheets.length && !shared.length && names.length && !sameTags)
		return `no stylesheet in common (${page.stylesheets.join(", ") || "none"} vs ${reference.stylesheets.join(", ")}), and a different header and footer`;
	return undefined;
}

/** Same-origin page paths that a page links to, in order, without assets. */
export function pageLinks(html: string, base: URL): string[] {
	const paths: string[] = [];
	for (const match of html.matchAll(/<a\b[^>]*\bhref=(?:"([^"]*)"|'([^']*)')/gi)) {
		try {
			const url = new URL((match[1] ?? match[2])!, base);
			if (url.origin !== base.origin) continue;
			if (/\.(?!html?$)\w{2,5}$/i.test(url.pathname)) continue;
			if (!paths.includes(url.pathname)) paths.push(url.pathname);
		} catch {
			continue;
		}
	}
	return paths;
}

export type Caching = {
	/** `cached`: a cache or static file served it. `none`: no sign of a cache. */
	kind: "cached" | "none";
	evidence: string;
	devServer: boolean;
};

const CACHE_HEADERS = [
	"x-nextjs-cache",
	"x-vercel-cache",
	"cf-cache-status",
	"x-cache",
	"x-cache-status",
	"x-proxy-cache",
	"x-netlify-cache",
	"cache-status",
];

const CACHE_POLICY_HEADERS = [
	"cache-control",
	"cdn-cache-control",
	"surrogate-control",
	"vercel-cdn-cache-control",
	"cloudflare-cdn-cache-control",
];

/**
 * The shape of a page's caching headers, framework-neutral: the cache policies' values and which
 * cache-status headers are present (not their values, like HIT or MISS, nor `Age`, which change
 * from request to request). A change in caching (a shorter lifetime, a cache removed) changes it.
 */
export function cacheHeaderShape(headers: Headers): string {
	const policies = CACHE_POLICY_HEADERS.flatMap((name) => {
		const value = headers.get(name);
		return value ? [`${name}: ${value.toLowerCase().replace(/\s+/g, "")}`] : [];
	});
	const statuses = [...CACHE_HEADERS, "x-nextjs-prerender"].filter((name) => headers.has(name));
	return [...policies, ...statuses].join("; ") || "none";
}

/** How a page's second response was served, from its headers. Headers can't prove a page isn't cached. */
/** Signs in a page's HTML that a development server served it. */
export const DEV_SERVER =
	/\/@vite\/client|webpack-hmr|__nextDevClientId|turbopack-hmr|\[turbopack\]_browser_dev|_next\/static\/chunks\/[^"]*hmr|livereload\.js|__hugo_livereload/i;

export function classifyCaching(headers: Headers, html: string): Caching {
	const devServer = DEV_SERVER.test(html);
	const evidence: string[] = [];
	for (const name of CACHE_HEADERS) {
		const value = headers.get(name);
		if (value && /hit|stale|prerender|revalidated/i.test(value)) evidence.push(`${name}: ${value}`);
	}
	if (headers.get("x-nextjs-prerender")) evidence.push("x-nextjs-prerender");
	const age = Number(headers.get("age"));
	if (age > 0) evidence.push(`age: ${age}`);
	if (evidence.length) return { kind: "cached", evidence: evidence.join(", "), devServer };

	const cacheControl = headers.get("cache-control") ?? "";
	const lastModified = headers.get("last-modified");
	if (lastModified && headers.get("etag") && !/no-store|private/i.test(cacheControl))
		return {
			kind: "cached",
			evidence: `static file: last-modified ${lastModified}`,
			devServer,
		};
	return {
		kind: "none",
		evidence: !cacheControl
			? "no cache headers"
			: /max-age=[1-9]/i.test(cacheControl)
				? `cache-control: ${cacheControl}; a lifetime alone isn't a cache`
				: `cache-control: ${cacheControl}`,
		devServer,
	};
}

// --- Previews ---

const escapeHtml = (text: string) =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type TextSlot = { text: string; set: (text: string) => void };

/** Text values in a document's Core API data: rich text blocks and key text fields. */
function textSlots(data: Record<string, unknown>): TextSlot[] {
	const slots: TextSlot[] = [];
	const walk = (value: unknown, key?: string, parent?: Record<string, unknown>) => {
		if (Array.isArray(value)) value.forEach((item) => walk(item));
		else if (value && typeof value === "object") {
			const object = value as Record<string, unknown>;
			const content = object.content as Record<string, unknown> | undefined;
			if (typeof object.type === "string" && content && typeof content.text === "string")
				slots.push({ text: content.text, set: (text) => (content.text = text) });
			for (const [k, v] of Object.entries(object)) walk(v, k, object);
		} else if (
			typeof value === "string" &&
			parent &&
			key &&
			!/_TYPE$|_POSITION$|INTERNAL/.test(key)
		) {
			const type =
				parent[`${key}_TYPE`] ??
				Object.entries(data).find(([k]) => k.endsWith(`.${key}_TYPE`))?.[1];
			if (type === "Text") slots.push({ text: value, set: (text) => (parent[key] = text) });
		}
	};
	for (const [key, value] of Object.entries(data)) walk(value, key, data);
	return slots;
}

/** The rich text and key text values of a document's Core API data. */
export const coreTexts = (data: Record<string, unknown>): string[] =>
	textSlots(data).map((slot) => slot.text);

/**
 * A copy of a document's data with a marker added to a text the live page shows, so a check can
 * find the draft in a previewed page. `undefined` if the page shows none of its text.
 */
export function markDraft(
	data: Record<string, unknown>,
	html: string,
	marker: string,
): Record<string, unknown> | undefined {
	const copy = structuredClone(data);
	const slot = textSlots(copy).find(
		(slot) => slot.text.trim().length >= 4 && html.includes(escapeHtml(slot.text.trim())),
	);
	if (!slot) return undefined;
	slot.set(`${slot.text} ${marker}`);
	return copy;
}

/** The cookies a response sets, as a `Cookie` header. */
export function cookieHeader(headers: Headers): string {
	return headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0]!)
		.join("; ");
}

/** Texts of a Content API document's data: rich text blocks and plain strings. */
export function contentTexts(value: unknown): string[] {
	if (typeof value === "string") return /^https?:|^#[0-9a-f]{6}$/i.test(value) ? [] : [value];
	if (Array.isArray(value)) return value.flatMap(contentTexts);
	if (value && typeof value === "object") {
		const object = value as Record<string, unknown>;
		if ("link_type" in object || "dimensions" in object) return [];
		if (typeof object.text === "string" && "spans" in object) return [object.text];
		return Object.entries(object).flatMap(([key, v]) =>
			/^(type|key|variation|version|id|slice_type|slice_label)$/.test(key) ? [] : contentTexts(v),
		);
	}
	return [];
}

/** Whether a page shows one of the texts. */
export const showsText = (html: string, texts: string[]): boolean =>
	texts.some((text) => text.trim().length >= 4 && html.includes(escapeHtml(text.trim())));

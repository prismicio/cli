import type {
	DynamicCustomTypeModel,
	DynamicWidgetModel,
	SharedSliceModel,
} from "@prismicio/types-internal";
import { pascalCase } from "change-case";

const fence = (lang: string, code: string, filename?: string): string =>
	`\`\`\`${lang}${filename ? ` filename=${filename}` : ""}\n${code.trim()}\n\`\`\``;

export type ReferenceContext = {
	/** Print requirements without framework reference code. The default; `PRISMIC_REFERENCE_MODE=nextjs` prints inline Next.js code instead. */
	agnostic: boolean;
	/** The project's framework, when it has a Prismic guide. */
	framework?: string;
};

/** Whether the output omits inline framework code. Set `PRISMIC_REFERENCE_MODE=nextjs` for inline Next.js code. */
export function isAgnosticReference(): boolean {
	return process.env.PRISMIC_REFERENCE_MODE !== "nextjs";
}

export function referenceContext(framework?: string): ReferenceContext {
	return { agnostic: isAgnosticReference(), framework };
}

const GUIDES: Record<string, string> = { next: "nextjs", nuxt: "nuxt", sveltekit: "sveltekit" };

/** The docs page with code for the project's framework, or the framework-neutral guide. */
function guide(ctx: ReferenceContext, anchor = ""): string {
	const page = ctx.framework ? GUIDES[ctx.framework] : undefined;
	return page ? `prismic docs view ${page}` : `prismic docs view integrate${anchor}`;
}

const OFFICIAL =
	"Next.js: `@prismicio/next` and `@prismicio/react`; Nuxt: `@nuxtjs/prismic`; SvelteKit: `@prismicio/svelte`";

const architecture = `
### 1. Choose the architecture

Decide this before you write code, and report it at the end (step 9).

- **Static output with a rebuild (the default).** The build fetches published content and writes an HTML file for every page into the build output folder; a CDN or any static file host serves that folder as is (not an archive, a database, or a data file that a server renders). A server may serve these files as they are, like a Node adapter or a Go file server. Prismic's webhook calls the host's deploy hook, which rebuilds the site (30–120 s). A framework that renders on request prerenders its page routes. Only the preview route, previewed pages, and the slice simulator run on request, in host functions or one small preview deployment, with the site's own templates; with a static site generator, they run the generator itself.
- **Cached server rendering.** Only when the site has a shared, purgeable cache: one cache for all server instances, that survives restarts and deploys, and that purges per document. A cache counts as shared when the host or a configured cache handler makes it shared: a framework's page or data cache on a host that shares it (like Next.js on Vercel) or with a shared cache handler, a CDN that purges by tag or URL, or a shared store (like Redis or the framework's cache backend). The same framework cache on a self-hosted single instance is per instance, so it doesn't count. Cache the rendered page (a page, action, or fragment cache keyed by document), not just API data that templates render on each request. A webhook route purges the changed documents' pages, so updates show in seconds. Each page response says whether the cache served it: \`X-Cache: HIT\` or \`MISS\`, or a \`Cache-Status\` header, set where the cache answers. The same server renders previews and the slice simulator, uncached.

Never ship these, even for a small site:
- Rendering from Prismic on every request with no cache.
- Rendering each request from a build-time snapshot (a JSON file, a database, or an archive). It is neither architecture: every request still runs the app server, and a CDN can't serve it. \`prismic check\` fails it, even after a passing publish test.
- A cache in process memory, or a short cache lifetime with no purge (like \`s-maxage=60\` alone).
- A \`Cache-Control\` lifetime (like \`max-age=60\` or \`s-maxage=60\`) added to a page rendered on request, as if it were a cache. Nothing in front of the server honors it. \`prismic check\` ignores it.
- Polling Prismic for changes: timers, cron jobs, or a check of the master ref on each request.
- Rendering pages outside the site's framework or generator and pasting the HTML in. Render rich text and slices in the stack's own templates (Hugo can); the JavaScript serializer is only for JavaScript stacks.

The project's current setup doesn't choose for you: a framework in server mode can prerender. Fully static output and instant updates can't both hold. Details: \`prismic docs view integrate#choose-an-architecture\`.
`.trim();

const rules = `
### 2. Rules for every stack

- **Official integration first.** When Prismic has one for the framework (${OFFICIAL}), use it with \`@prismicio/client\`. Where it differs from the protocol details below (route names, a redirect in the browser, the cookies it sets), follow the integration.
- **Framework conventions first.** Fetch data, render templates, route, and cache with the framework's or generator's own features. Check its documentation for each one, and write custom code only for what it doesn't do. A static site generator fetches content with its own data features (remote data, data files, or content adapters) and renders slices in its own templates: \`prismic docs view integrate#static-site-generators\`.
- **A prebuild step is an exception.** Add a script that writes files for a generator only for a feature you looked for in its documentation and found missing (like creating pages from remote data, or converting rich text to HTML). Name that feature, and where you checked, in a comment at the top. Write it as a shell script or in the stack's own language, and run the same step for the build, previews, and the slice simulator.
- **No JavaScript layer on other stacks.** Other languages need no Prismic package and no Node.js: call the Content API over HTTP and render with the site's own templates. The only JavaScript is the slice simulator's browser script (step 6).
- **One set of templates.** Pages, previews, and the slice simulator render with the same templates or components. No separate preview renderer or HTML shell. Draft content never reaches the static output or a cache that visitors share.

**Existing projects.**
- Prismic pages are real pages of the existing framework or generator (like Hugo content adapters), with its layout, partials, and components. Keep the simulator free of site chrome the least invasive way (a bare layout or a layout prop), without moving pages into a new route group.
- Reuse the project's cache store, data helpers, tests, deploy target, and conventions. Add no runtime or package manager it doesn't use. Extend an existing revalidate or webhook route for the same cache to handle \`api-update\`, or say why a separate one is better.
- Don't shadow existing routes: prefix Prismic routes, or skip UIDs that match existing pages and warn. Say which. Keep trailing-slash redirects.
- Page caches: tests use a separate cache. Adding the toolbar changes pages already cached: purge them or change their keys. Rerun \`prismic check\` after anything that writes to the page cache.
- Static host: keep the deploy target and output folder. Serve previews and the simulator from host functions or a separate preview deployment (not in folders like \`.astro\`), and name its build and start commands.
- Keep forced HTTPS in production; disable it only for local serving, behind an environment variable.
- Run the project's build, tests, lint, and type check too.
`.trim();

const checks = `
### 9. Check the integration before you finish

Done means \`prismic check\` ends with \`DONE\`: no FAIL, and a publish test proved that published changes reach the site.

1. Start the site as it runs in production: build it and serve the build output (static output), or run the server in production mode (cached server rendering). Use the dev server only if the stack has no production mode.
2. Run \`npx prismic check http://localhost:<port>\`. With cached server rendering, add \`--webhook <path of your webhook route>\`. It checks the pages, the toolbar, caching, a real draft preview, each slice in the slice simulator, and the URLs registered with Prismic. It doesn't change published content: it saves a draft with a marker, previews it, and discards it.
3. Fix every FAIL, then run it again, until no FAIL is left. Fix the cause, not the signal: a header that changes a result without changing how the site serves pages proves nothing.
4. Without a publish, the check can't prove freshness, so it ends with \`NOT DONE: freshness unproven\` and prints the next step: run it again with \`--publish-test\` (and \`--rebuild "<build command>"\` with static output, or \`--webhook <path>\` with cached server rendering). It publishes a marker change to one document, checks that the page stays the same until the rebuild or webhook call and changes at once after it, then publishes the original back. The check says whether the repository shows signs of a live site (preview URLs or webhooks that aren't local). With none, run the command it prints: an existing repository with content isn't a live site by itself. With a live site, it prints no command: run the publish test on a Prismic environment that isn't production (\`--repo <environment domain>\`), or ask the user first. Never run it on a live production repository on your own. Then end with the line \`NOT DONE: freshness unproven\`, and ask the user whether you may run the publish test on the repository, or which environment to use. A passed publish test counts in later checks of the same repository and site URL for 30 days, while the routes, how the page is served, its caching headers, and the publish webhooks stay the same. It proves freshness only: a page rendered on each request still fails. Run it again after you change how pages are fetched, cached, or rebuilt.
5. For each WARN, fix it or say in your final message why it doesn't apply.
6. Start your final message with \`Architecture: static output with a rebuild\` or \`Architecture: cached server rendering\`, then the last \`Result:\` line and the verdict line (\`DONE\` or \`NOT DONE\`) of \`prismic check\`, and for each WARN, the fix or why it doesn't apply.
`.trim();

export function setupReference(ctx: ReferenceContext = referenceContext()): string {
	const { agnostic } = ctx;
	const code = (...blocks: string[]) => (agnostic ? "" : `\n${blocks.join("\n\n")}\n`);
	const nextOnly = (text: string) => (agnostic ? "" : text);
	const intro = agnostic
		? `Keep the names in **Requirements** so later CLI output (slices, pages, types) still applies. ${
				ctx.framework === "next"
					? "This is a Next.js project: for idiomatic code of each requirement, read `prismic docs view nextjs`."
					: ctx.framework
						? `For idiomatic code of each requirement, read \`${guide(ctx)}\`.`
						: "For details of each requirement, with protocols that work in any language, read `prismic docs view integrate`."
			}`
		: `Keep the names in **Requirements** so later CLI output (slices, pages, types) still applies. Framework guides with idiomatic details: \`prismic docs view nextjs\`, \`prismic docs view nuxt\`, \`prismic docs view sveltekit\`. For any other framework or language, read \`prismic docs view integrate\`. Notes marked "Next.js only" apply only to the Next.js reference.`;
	return `
## Integrate Prismic into the website

${intro}

${architecture}

${rules}

### 3. Prismic client module

Requirements:
- Export \`repositoryName\`: the \`repositoryName\` in \`prismic.config.json\`, unless an environment variable selects an environment.
- Export \`createClient()\`: a Prismic client for the repository that uses the \`routes\` in \`prismic.config.json\`, so documents resolve to URLs. Without \`@prismicio/client\`, send the routes as the Content API's \`routes\` parameter.
${code(
	`Reference:\n${fence("sh", "npm install @prismicio/client @prismicio/react @prismicio/next")}`,
	fence(
		"ts",
		`
import { createClient as baseCreateClient, type ClientConfig } from "@prismicio/client";
import prismicConfig from "./prismic.config.json";

export const repositoryName =
  process.env.NEXT_PUBLIC_PRISMIC_ENVIRONMENT || prismicConfig.repositoryName;

export function createClient(config: ClientConfig = {}) {
  return baseCreateClient(repositoryName, {
    routes: prismicConfig.routes,
    ...config,
  });
}
`,
		"prismicio.ts",
	),
)}
### 4. Slice components map

Requirements:
- One component, partial, or template for each slice, found by the slice's ID: a map from ID to component, or a naming convention like \`slices/<id>.html\`. A slice zone renders a page's slices in order, picking each one by \`slice_type\`. Pages, previews, and the slice simulator render slice zones with it.
- It starts empty. Later CLI output tells you which components to add.
${code(
	`Reference:\n${fence(
		"ts",
		`
export const components = {};
`,
		"slices/index.ts",
	)}`,
)}
### 5. Previews

Requirements:
- A preview route (like \`GET /api/preview\`). Prismic opens it with \`token\`, \`documentId\`, and \`session\` query parameters. It sets the \`io.prismic.preview\` cookie to \`token\`, and the \`io.prismic.previewSession\` cookie to \`session\` when it is set (both \`Path=/; SameSite=None; Secure\`, not \`HttpOnly\`, no expiry). It resolves the document's URL (\`client.resolvePreviewURL({ previewToken, documentID, defaultURL: "/" })\`, or fetch \`documentId\` with \`token\` as the ref and the routes) and redirects there (307). If that fails (an expired token), it redirects to \`/\`. Official integrations may answer 200 and redirect in the browser instead; that's fine.
- An exit preview route (like \`GET /api/exit-preview\`). It deletes the cookie (same \`Path\`, \`SameSite\`, and \`Secure\`) and answers 200 with \`Cache-Control: no-store\`.
- With the cookie, pages fetch content with its URL-decoded value as the ref, uncached, and render it with the live templates. If the Content API rejects the ref, fall back to the master ref. PHP turns the dots in the cookie's name into underscores: read \`io_prismic_preview\` from \`$_COOKIE\` or the framework's cookie helper, or parse the raw \`Cookie\` header.
- A prerendered page can't read the cookie. Serve previews from a route rendered on request (like \`/preview/<uid>\`, or an optional route segment), or refresh the content in the browser.
- The Prismic toolbar script on every page: \`https://static.cdn.prismic.io/prismic.js?new=true&repo=<repositoryName>\`. It shows the preview bar and reloads the page when the preview changes or ends (it fires \`prismicPreviewUpdate\` and \`prismicPreviewEnd\` on \`window\`; call \`preventDefault()\` to handle them yourself).
- The Page Builder shows previews in an iframe from \`https://*.prismic.io\`, and after each save it reloads them through the preview route with a new token. Allow framing of previewed pages, the preview route, and the slice simulator: send \`Content-Security-Policy: frame-ancestors 'self' https://*.prismic.io\` and no \`X-Frame-Options\` (some frameworks, like Django, deny framing by default). Where the framework makes it easy, allow it only on these, not site-wide.
- Details: \`prismic docs view integrate#previews\`.
${code(
	`Reference:\n${fence(
		"ts",
		`
import type { NextRequest } from "next/server";
import { redirectToPreviewURL } from "@prismicio/next";
import { createClient } from "@/prismicio";

export async function GET(request: NextRequest) {
  const client = createClient();
  return await redirectToPreviewURL({ client, request });
}
`,
		"app/api/preview/route.ts",
	)}`,
	fence(
		"ts",
		`
import { exitPreview } from "@prismicio/next";

export function GET() {
  return exitPreview();
}
`,
		"app/api/exit-preview/route.ts",
	),
	`Add the lines marked + to the root layout, keeping what is already there:\n${fence(
		"tsx",
		`
+ import { PrismicPreview } from "@prismicio/next";
+ import { repositoryName } from "@/prismicio";

  export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
      <html lang="en">
        <body>{children}</body>
+       <PrismicPreview repositoryName={repositoryName} />
      </html>
    );
  }
`,
		"app/layout.tsx",
	)}`,
)}
### 6. Slice simulator

Requirements:
- A page (like \`/slice-simulator\`) that renders the slices in its \`state\` query parameter with the same slice templates as live pages. The Type Builder loads it in an iframe from \`https://*.prismic.io\` and sends it slices while editors model them. Only the Type Builder uses it; the Page Builder uses the preview route.
- With an official integration, use its simulator component, even where it renders in the browser: \`prismic check\` recognizes it. Don't write your own. Otherwise, the server reads the slices with \`JSON.parse(lzString.decompressFromEncodedURIComponent(state))\` (or an lz-string port), and a small browser script runs \`SimulatorManager\` from \`@prismicio/simulator/kit\`. Protocol, required DOM classes, and the script: \`prismic docs view integrate#slice-simulator\`.
- On a stack that isn't JavaScript, or has no bundler, import the script's two packages from a CDN in a \`<script type="module">\`: \`https://esm.sh/@prismicio/simulator@0.2/kit\` (\`SimulatorManager\`, \`StateEventType\`) and \`https://esm.sh/lz-string@1\`. Don't add npm, a \`package.json\`, or a bundler for it. If a CDN is blocked (a sandbox, or a strict Content Security Policy), vendor the files: copy the \`dist/\` folder of \`@prismicio/simulator\` into the static files and import \`dist/kit.js\` by path, and load \`lz-string\`'s \`libs/lz-string.min.js\` with a classic \`<script>\` (it defines \`LZString\`). \`npm pack @prismicio/simulator@0.2 lz-string@1\` downloads both without installing anything.
- Query string parsing turns \`+\` in \`state\` into a space. Turn spaces back into \`+\` before you decompress it (lz-string's own decompressor does this), and don't reject \`state\` for its characters.
${code(
	`Reference:\n${fence(
		"tsx",
		`
import { SliceSimulator, type SliceSimulatorParams, getSlices } from "@prismicio/next";
import { SliceZone } from "@prismicio/react";
import { components } from "@/slices";

export default async function SliceSimulatorPage({ searchParams }: SliceSimulatorParams) {
  const { state } = await searchParams;
  const slices = getSlices(state);

  return (
    <SliceSimulator>
      <SliceZone slices={slices} components={components} />
    </SliceSimulator>
  );
}
`,
		"app/slice-simulator/page.tsx",
	)}`,
	`Next.js only: with Cache Components, the page reads \`searchParams\`, so give it a loading boundary:\n${fence(
		"tsx",
		`
export default function Loading() {
  return null;
}
`,
		"app/slice-simulator/loading.tsx",
	)}`,
)}
### 7. Content updates

Requirements, for the architecture you chose:
- Static output with a rebuild: the build fetches published content with the master ref. Right after a publish, the CDN can still return the old master ref: retry until it differs from the last build's. Once deployed, register the host's deploy hook as the webhook: \`prismic webhook create <deploy hook URL>\`. The site needs no webhook route.
- Cached server rendering: cache pages or content for as long as possible, tagged with the IDs of the documents they show. Add a webhook route (like \`POST /api/revalidate\`). When the body's \`type\` is \`api-update\`, purge the IDs in its \`documents\` array, and only those; purge everything only when the payload has no document IDs. Once deployed, register it: \`prismic webhook create https://<your-domain>/api/revalidate\`.
${code(
	`Reference (Next.js only: pages tag their data with \`cacheTagPrismicPages()\`; see the page references the CLI prints for page types):\n${fence(
		"ts",
		`
import { NextResponse } from "next/server";
import { revalidatePrismicPages } from "@prismicio/next";

export async function POST(request: Request) {
  const body = await request.json();
  if (body.type === "api-update") revalidatePrismicPages(body.documents);

  return NextResponse.json({ revalidated: true, now: Date.now() });
}
`,
		"app/api/revalidate/route.ts",
	)}`,
)}
### 8. Register the development URLs with Prismic

Run these with the dev server's port and the paths you chose${nextOnly(" (the reference, Next.js, uses port 3000)")}:
${fence(
	"sh",
	`
npx prismic preview add http://localhost:<port>/api/preview --name Development
npx prismic preview set-simulator http://localhost:<port>/slice-simulator
`,
)}

The first time the user opens a slice preview in the Type Builder, Prismic asks for the simulator URL ("Set up your local simulator", prefilled with \`http://localhost:3000/slice-simulator\`), even when \`prismic preview set-simulator\` set another URL. Tell the user to enter their simulator URL there and click Connect.

${checks}
`;
}

export function typesReference(): string {
	return `
## Update the TypeScript types

The models changed. Regenerate the project's Prismic types file. Components and pages read the types from \`@prismicio/client\`'s \`Content\` namespace, such as \`Content.HeroSlice\` or \`Content.PageDocument\`.

${fence("sh", "npx prismic gen types > prismicio-types.d.ts")}
`;
}

type Fields = Record<string, DynamicWidgetModel>;

function fieldType(widget: DynamicWidgetModel): string {
	const config = "config" in widget ? (widget.config as Record<string, unknown>) : {};
	if (widget.type === "StructuredText") {
		const single = typeof config?.single === "string";
		return single ? "rich text (single block)" : "rich text";
	}
	if (widget.type === "Link") {
		const select = config?.select;
		if (select === "media") return "link to media";
		if (select === "document") return "content relationship";
		return config?.repeat ? "repeatable link" : "link";
	}
	return (
		(
			{
				Text: "key text",
				Image: "image",
				Boolean: "boolean",
				Color: "color",
				Date: "date",
				Timestamp: "timestamp",
				Number: "number",
				Select: "select",
				Embed: "embed",
				GeoPoint: "geopoint",
				Group: "group",
				Table: "table",
				IntegrationFields: "integration",
				UID: "UID",
				Slices: "slice zone",
			} as Record<string, string>
		)[widget.type] ?? widget.type
	);
}

function renderField(widget: DynamicWidgetModel, path: string): string {
	const config = "config" in widget ? (widget.config as Record<string, unknown>) : {};
	switch (widget.type) {
		case "StructuredText":
			return `<PrismicRichText field={${path}} />`;
		case "Image":
			return `<PrismicNextImage field={${path}} />`;
		case "Link":
			if (config?.repeat) {
				return `{${path}.map((link) => <PrismicNextLink key={link.key} field={link} />)}`;
			}
			return `<PrismicNextLink field={${path}} />`;
		case "Boolean":
			return `{${path} ? "Yes" : "No"}`;
		case "Embed":
			return `<div dangerouslySetInnerHTML={{ __html: ${path}.html ?? "" }} />`;
		case "GeoPoint":
			return `{${path}.latitude}, {${path}.longitude}`;
		case "Table":
			return `<PrismicTable field={${path}} />`;
		case "IntegrationFields":
			return `<pre>{JSON.stringify(${path}, null, 2)}</pre>`;
		case "Slices":
			return `<SliceZone slices={${path}} components={components} />`;
		case "Group": {
			const fields = (config?.fields ?? {}) as Fields;
			const inner = Object.entries(fields)
				.map(([id, field]) => `      ${renderField(field, `item.${id}`)}`)
				.join("\n");
			return `{${path}.map((item, i) => (\n    <div key={i}>\n${inner}\n    </div>\n  ))}`;
		}
		default:
			return `{${path}}`;
	}
}

function fieldList(fields: Fields, path: string): string {
	return Object.entries(fields)
		.map(([id, widget]) => {
			const nested =
				widget.type === "Group"
					? `\n${fieldList(
							((widget.config as { fields?: Fields })?.fields ?? {}) as Fields,
							`${path}.${id}[i]`,
						)
							.split("\n")
							.map((line) => `  ${line}`)
							.join("\n")}`
					: "";
			if (widget.type === "UID") return `- \`${path.replace(/\.data$/, "")}.uid\`: UID`;
			return `- \`${path}.${id}\`: ${fieldType(widget)}${nested}`;
		})
		.join("\n");
}

function sliceFields(model: SharedSliceModel): string {
	return model.variations
		.map((variation) => {
			const primary = (variation.primary ?? {}) as Fields;
			const items = (variation.items ?? {}) as Fields;
			const lines = [
				fieldList(primary, "slice.primary"),
				Object.keys(items).length ? `- \`slice.items[i]\` (legacy repeatable zone):` : "",
				fieldList(items, "  slice.items[i]"),
			].filter(Boolean);
			return `- Variation \`${variation.id}\` ("${variation.name}")${lines.length ? `\n${lines.join("\n").replace(/^/gm, "  ")}` : ": no fields"}`;
		})
		.join("\n");
}

function sliceComponent(model: SharedSliceModel): string {
	const name = pascalCase(model.name);
	const type = `${pascalCase(model.id)}Slice`;
	const render = (fields: Fields, indent: string) =>
		Object.entries(fields)
			.map(([id, widget]) => `${indent}${renderField(widget, `slice.primary.${id}`)}`)
			.join("\n");
	const markup =
		model.variations.length === 1
			? render((model.variations[0].primary ?? {}) as Fields, "      ")
			: model.variations
					.map((variation) => {
						const inner =
							render((variation.primary ?? {}) as Fields, "          ") ||
							"          {/* No fields yet. */}";
						return `      {slice.variation === "${variation.id}" && (\n        <>\n${inner}\n        </>\n      )}`;
					})
					.join("\n");
	const used = new Set<string>();
	const collect = (fields: Fields) => {
		for (const widget of Object.values(fields)) {
			used.add(widget.type);
			if (widget.type === "Group")
				collect(((widget.config as { fields?: Fields })?.fields ?? {}) as Fields);
		}
	};
	for (const variation of model.variations) collect((variation.primary ?? {}) as Fields);
	const react = [
		"type SliceComponentProps",
		used.has("StructuredText") && "PrismicRichText",
		used.has("Table") && "PrismicTable",
	]
		.filter(Boolean)
		.join(", ");
	const next = [used.has("Image") && "PrismicNextImage", used.has("Link") && "PrismicNextLink"]
		.filter(Boolean)
		.join(", ");
	const imports = [
		`import type { Content } from "@prismicio/client";`,
		`import { ${react} } from "@prismicio/react";`,
		next && `import { ${next} } from "@prismicio/next";`,
	]
		.filter(Boolean)
		.join("\n");
	return `
${imports}

type ${name}Props = SliceComponentProps<Content.${type}>;

export default function ${name}({ slice }: ${name}Props) {
  return (
    <section data-slice-type={slice.slice_type} data-slice-variation={slice.variation}>
${markup}
    </section>
  );
}
`;
}

function hasFields(model: SharedSliceModel): boolean {
	return model.variations.some(
		(variation) =>
			Object.keys(variation.primary ?? {}).length + Object.keys(variation.items ?? {}).length > 0,
	);
}

const FIELD_RENDERING: Record<string, string> = {
	"rich text": "convert the blocks and spans to HTML (`asHTML()` in JavaScript), escaping text",
	"rich text (single block)": "convert the block to HTML (`asHTML()` in JavaScript), escaping text",
	image: "an `<img>` with `url`, `alt`, and `dimensions`",
	link: "an `<a>` to its `url` (resolved by the routes) when it is filled",
	"repeatable link": "one `<a>` for each link",
	"link to media": "an `<a>` to its `url`",
	"content relationship": "an `<a>` to the linked document's `url`",
	embed: "its `html`",
};

function renderingNotes(model: SharedSliceModel): string {
	const types = new Set<string>();
	const collect = (fields: Fields) => {
		for (const widget of Object.values(fields)) {
			types.add(fieldType(widget));
			if (widget.type === "Group")
				collect(((widget.config as { fields?: Fields })?.fields ?? {}) as Fields);
		}
	};
	for (const variation of model.variations) {
		collect((variation.primary ?? {}) as Fields);
		collect((variation.items ?? {}) as Fields);
	}
	return [...types]
		.filter((type) => FIELD_RENDERING[type])
		.map((type) => `- ${type}: ${FIELD_RENDERING[type]}`)
		.join("\n");
}

function sliceSpec(model: SharedSliceModel, ctx: ReferenceContext): string {
	const name = pascalCase(model.name);
	if (!hasFields(model)) {
		return `The slice has no fields yet. Later commands that add fields print the full component. If you are still building the model, write the component when it is done.`;
	}
	if (ctx.agnostic) {
		const variations = model.variations.map((variation) => `\`${variation.id}\``).join(", ");
		const notes = renderingNotes(model);
		return `
Requirements:
- A component, partial, or template that renders \`${model.id}\` slices, in the project's own framework and language. It receives one slice: \`slice.slice_type\` (\`"${model.id}"\`), \`slice.variation\`, and \`slice.primary\` (plus \`slice.items\` for legacy repeatable zones).
- ${model.variations.length > 1 ? `Switch on \`slice.variation\` (${variations}) and render each variation's fields.` : `It has one variation, ${variations}.`}
- The slice zone finds it by the ID \`${model.id}\` (the slice components map, or the naming convention you chose). Pages, previews, and the slice simulator all render it from there.
- Render every field of every variation; style it like the rest of the website. Wrap it in an element with \`data-slice-type\` and \`data-slice-variation\`.
- Code examples: \`${guide(ctx, "#slices")}\`.

Fields:
${sliceFields(model)}
${notes ? `\nRendering:\n${notes}\n` : ""}`.trim();
	}
	return `
Requirements:
- A component that renders \`${model.id}\` slices. It receives the slice (\`slice.slice_type\`, \`slice.variation\`, \`slice.primary\`).
- The slice components map has it under the key \`${model.id}\`.
- Render every field of every variation; style it like the rest of the website.

Fields:
${sliceFields(model)}

Reference:
${fence("tsx", sliceComponent(model), `slices/${name}/index.tsx`)}

Add it to the map:
${fence("ts", `import ${name} from "./${name}";\n\nexport const components = {\n  // ...\n  ${model.id}: ${name},\n};`, "slices/index.ts")}
`.trim();
}

export function sliceCreatedReference(
	model: SharedSliceModel,
	ctx: ReferenceContext = referenceContext(),
): string {
	return `
## Write the "${model.name}" slice component (id: \`${model.id}\`)

${sliceSpec(model, ctx)}
`;
}

function importHint(widget: DynamicWidgetModel): string {
	const source = (
		{
			StructuredText: ["PrismicRichText", "@prismicio/react"],
			Table: ["PrismicTable", "@prismicio/react"],
			Image: ["PrismicNextImage", "@prismicio/next"],
			Link: ["PrismicNextLink", "@prismicio/next"],
		} as Record<string, string[]>
	)[widget.type];
	return source ? ` (import \`${source[0]}\` from \`${source[1]}\`)` : "";
}

function renderHint(widget: DynamicWidgetModel, path: string): string {
	return ` Render it, for example: \`${renderField(widget, path).replace(/\n\s*/g, " ")}\`${importHint(widget)}`;
}

function diffFields(before: Fields, after: Fields, path: string, brief = false): string[] {
	const lines: string[] = [];
	for (const [id, widget] of Object.entries(after)) {
		const previous = before[id];
		if (!previous) {
			lines.push(
				`- Added \`${path}.${id}\` (${fieldType(widget)}).${brief ? "" : renderHint(widget, `${path}.${id}`)}`,
			);
		} else if (JSON.stringify(previous) !== JSON.stringify(widget)) {
			if (previous.type !== widget.type || fieldType(previous) !== fieldType(widget)) {
				lines.push(
					`- Changed \`${path}.${id}\` from ${fieldType(previous)} to ${fieldType(widget)}.${brief ? "" : renderHint(widget, `${path}.${id}`)}`,
				);
			} else if (widget.type === "Group") {
				const inner = diffFields(
					((previous.config as { fields?: Fields })?.fields ?? {}) as Fields,
					((widget.config as { fields?: Fields })?.fields ?? {}) as Fields,
					`item`,
					brief,
				);
				if (inner.length)
					lines.push(
						`- Changed the group \`${path}.${id}\`; for each \`item\`:`,
						...inner.map((line) => `  ${line}`),
					);
			}
		}
	}
	for (const [id, widget] of Object.entries(before)) {
		if (!after[id])
			lines.push(`- Removed \`${path}.${id}\` (${fieldType(widget)}). Stop rendering it.`);
	}
	return lines;
}

export function sliceUpdatedReference(
	before: SharedSliceModel,
	after: SharedSliceModel,
	ctx: ReferenceContext = referenceContext(),
): string | undefined {
	const lines: string[] = [];
	for (const variation of after.variations) {
		const previous = before.variations.find((v) => v.id === variation.id);
		if (!previous) {
			lines.push(
				`- Added variation \`${variation.id}\` ("${variation.name}"). Render it when \`slice.variation === "${variation.id}"\`.`,
			);
		}
		const changes = [
			...diffFields(
				(previous?.primary ?? {}) as Fields,
				(variation.primary ?? {}) as Fields,
				"slice.primary",
				true,
			),
			...diffFields(
				(previous?.items ?? {}) as Fields,
				(variation.items ?? {}) as Fields,
				"slice.items[i]",
				true,
			),
		];
		if (changes.length) {
			lines.push(
				after.variations.length > 1
					? `- In variation \`${variation.id}\`:\n${changes.map((line) => `  ${line}`).join("\n")}`
					: changes.join("\n"),
			);
		}
	}
	for (const variation of before.variations) {
		if (!after.variations.some((v) => v.id === variation.id)) {
			lines.push(`- Removed variation \`${variation.id}\`. Remove the code that renders it.`);
		}
	}
	if (before.name !== after.name)
		lines.push(
			`- Renamed to "${after.name}". Rename the component if its name follows the slice's.`,
		);
	if (lines.length === 0) return;
	return `
## Update the "${after.name}" slice component (id: \`${after.id}\`)

This replaces earlier instructions for this slice. Changes:
${lines.join("\n")}

${sliceSpec(after, ctx)}
`;
}

export function sliceDeletedReference(model: SharedSliceModel): string {
	return `
## Remove the "${model.name}" slice component (id: \`${model.id}\`)

Delete the component and remove the \`${model.id}\` key from the slice components map.
`;
}

function pageFile(
	model: DynamicCustomTypeModel,
	routePath: string,
): { path: string; code: string } {
	const segments = routePath
		.split("/")
		.filter(Boolean)
		.map((segment) => (segment.startsWith(":") ? `[${segment.slice(1)}]` : segment));
	const folder = segments.join("/");
	const path = `app/${folder ? `${folder}/` : ""}page.tsx`;
	const route = `/${folder}`;
	const fields: Fields = Object.assign({}, ...Object.values(model.json));
	const hasSlices = Object.values(fields).some((widget) => widget.type === "Slices");
	const hasSeo = "meta_title" in fields;
	const sliceZone =
		Object.entries(fields).find(([, widget]) => widget.type === "Slices")?.[0] ?? "slices";
	const body = hasSlices
		? `<SliceZone slices={page.data.${sliceZone}} components={components} />`
		: `<main>{/* Render page.data fields here. */}</main>`;
	const imports = [
		hasSeo && `import type { Metadata } from "next";`,
		`import { cacheLife } from "next/cache";`,
		`import { notFound } from "next/navigation";`,
		hasSlices && `import { SliceZone } from "@prismicio/react";`,
		`import { cacheTagPrismicPages, getPreviewRef } from "@prismicio/next";`,
		`import { createClient } from "@/prismicio";`,
		hasSlices && `import { components } from "@/slices";`,
	]
		.filter(Boolean)
		.join("\n");
	const metadata = (args: string, call: string) =>
		hasSeo
			? `
export async function generateMetadata(${args}): Promise<Metadata> {
${call}
  return {
    title: page.data.meta_title,
    description: page.data.meta_description,
    openGraph: { images: [{ url: page.data.meta_image.url ?? "" }] },
  };
}
`
			: "";
	if (model.repeatable) {
		return {
			path,
			code: `
${imports}

export default async function Page({ params }: PageProps<"${route}">) {
  const { uid } = await params;
  const page = await getPage(uid, await getPreviewRef());

  return ${body};
}
${metadata(`{ params }: PageProps<"${route}">`, `  const { uid } = await params;\n  const page = await getPage(uid, await getPreviewRef());`)}
export async function generateStaticParams() {
  const client = createClient();
  const pages = await client.getAllByType("${model.id}");

  return pages.map((page) => ({ uid: page.uid }));
}

async function getPage(uid: string, ref?: string) {
  "use cache";
  cacheLife("max");
  const client = createClient();
  const page = await client.getByUID("${model.id}", uid, { ref }).catch(() => notFound());
  cacheTagPrismicPages([page]);
  return page;
}
`,
		};
	}
	return {
		path,
		code: `
${imports}

export default async function Page() {
  const page = await getPage(await getPreviewRef());

  return ${body};
}
${metadata("", "  const page = await getPage(await getPreviewRef());")}
async function getPage(ref?: string) {
  "use cache";
  cacheLife("max");
  const client = createClient();
  const page = await client.getSingle("${model.id}", { ref }).catch(() => notFound());
  cacheTagPrismicPages([page]);
  return page;
}
`,
	};
}

export function pageReference(
	model: DynamicCustomTypeModel,
	routePath: string,
	ctx: ReferenceContext = referenceContext(),
): string {
	const { path, code } = pageFile(model, routePath);
	const fields = Object.entries(model.json)
		.map(
			([tab, tabFields]) =>
				`- Tab "${tab}"\n${fieldList(tabFields as Fields, "page.data").replace(/^/gm, "  ")}`,
		)
		.join("\n");
	const fetchBy = model.repeatable
		? `by its UID (\`getByUID("${model.id}", uid)\`${ctx.agnostic ? `, or the Content API filter \`[[at(my.${model.id}.uid, "<uid>")]]\`` : ""})`
		: `as a singleton (\`getSingle("${model.id}")\`${ctx.agnostic ? `, or the Content API filter \`[[at(document.type, "${model.id}")]]\`` : ""})`;
	if (ctx.agnostic) {
		const fieldsOf: Fields = Object.assign({}, ...Object.values(model.json));
		const zone = Object.entries(fieldsOf).find(([, widget]) => widget.type === "Slices")?.[0];
		return `
## Write the page for the "${model.label ?? model.id}" page type (id: \`${model.id}\`)

Requirements:
- Serve the type's documents at its route, \`${routePath}\` (from \`prismic.config.json\`; edit it there to change the URL, and keep the two in sync).${model.repeatable ? " Generate or route one page for each document." : ""}
- Fetch the document ${fetchBy}, with the routes so links resolve, and with the preview ref when previewing. Answer 404 when it does not exist.
- Render it with the project's own templates: ${zone ? `the slice zone \`page.data.${zone}\` (each slice by its \`slice_type\`), and ` : ""}its other fields, like SEO fields in \`<head>\`. Include the Prismic toolbar script.
- Follow the architecture you chose: with cached server rendering, cache the page and tag it with the document's ID so the webhook purges it; with static output, write it at build time with the master ref. Previews render it with the same templates and never reach the cache or the static output.
- Code examples: \`${guide(ctx, "#pages")}\`.

Fields:
${fields}
`;
	}
	return `
## Write the page for the "${model.label ?? model.id}" page type (id: \`${model.id}\`)

Requirements:
- Serve the type's documents at its route, \`${routePath}\` (from \`prismic.config.json\`; edit it there to change the URL, and keep the two in sync).
- Fetch the document with the Prismic client, ${fetchBy}, with the preview ref when previewing. Answer 404 when it does not exist. (Next.js only: in the reference, the page reads the preview cookie and then streams, so an unknown ${model.repeatable ? "UID" : "page"} renders the not-found page with HTTP status 200. That is a known Cache Components limit.)
- Render its slice zone with the slice components map, and its other fields.
- Cache the content for as long as possible and tag it with the document so the webhook route can invalidate it (or prebuild it, with static output). Don't cache previewed content. Uncached rendering is for local development only.
- Next.js only: the route types (\`PageProps\`) are generated during \`next dev\` or \`next build\`. Run \`npx next typegen\` before \`tsc\`.

Fields:
${fields}

Reference:
${fence("tsx", code, path)}
`;
}

export function typeUpdatedReference(
	before: DynamicCustomTypeModel,
	after: DynamicCustomTypeModel,
	ctx: ReferenceContext = referenceContext(),
): string | undefined {
	const fieldsOf = (model: DynamicCustomTypeModel): Fields =>
		Object.assign({}, ...Object.values(model.json));
	const lines = diffFields(
		fieldsOf(before),
		fieldsOf(after),
		after.format === "page" ? "page.data" : "document.data",
		ctx.agnostic,
	);
	const zone = (model: DynamicCustomTypeModel) =>
		Object.values(fieldsOf(model)).flatMap((widget) =>
			widget.type === "Slices" ? Object.keys((widget.config?.choices ?? {}) as object) : [],
		);
	const added = zone(after).filter((id) => !zone(before).includes(id));
	const removed = zone(before).filter((id) => !zone(after).includes(id));
	const sliceLines = [
		...added.map(
			(id) =>
				`- Connected slice \`${id}\` to the slice zone. Make sure the slice components map has a component for it.`,
		),
		...removed.map((id) => `- Disconnected slice \`${id}\` from the slice zone.`),
	];
	const fieldLines = lines.filter((line) => !/slice zone/.test(line) || !/Changed/.test(line));
	if (fieldLines.length === 0 && sliceLines.length === 0) return;
	const where = after.format === "page" ? "the page that renders it" : "the code that reads it";
	return `
## Update ${where}: "${after.label ?? after.id}" (id: \`${after.id}\`)

${[...fieldLines, ...sliceLines].join("\n")}
`;
}

export function typeDeletedReference(model: DynamicCustomTypeModel): string {
	return `
## Remove the code for the "${model.label ?? model.id}" type (id: \`${model.id}\`)

${model.format === "page" ? "Delete its page. Its route was removed from `prismic.config.json`." : "Delete the code that reads it."}
`;
}

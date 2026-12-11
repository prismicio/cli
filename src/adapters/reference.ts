import type {
	DynamicCustomTypeModel,
	DynamicWidgetModel,
	SharedSliceModel,
} from "@prismicio/types-internal";
import { pascalCase } from "change-case";

const fence = (lang: string, code: string, filename?: string): string =>
	`\`\`\`${lang}${filename ? ` filename=${filename}` : ""}\n${code.trim()}\n\`\`\``;

export function setupReference(): string {
	return `
## Integrate Prismic into the website

Write each piece below. Keep the names in **Requirements** so later CLI output (slices, pages, types) still applies. Framework guides with idiomatic details: \`prismic docs view nextjs\`, \`prismic docs view nuxt\`, \`prismic docs view sveltekit\`. For any other framework, and for languages other than JavaScript, read \`prismic docs view integrate\` first: it explains each requirement without an SDK. Notes marked "Next.js only" apply only to the Next.js reference; skip them in other frameworks.

### 1. Install packages

\`@prismicio/client\` works in any JavaScript runtime. Add the official integration for the framework if there is one (Next.js: \`@prismicio/next\` and \`@prismicio/react\`; Nuxt: \`@nuxtjs/prismic\`; SvelteKit: \`@prismicio/svelte\`). Other languages call the Content API over HTTP.

Reference:
${fence("sh", "npm install @prismicio/client @prismicio/react @prismicio/next")}

### 2. Prismic client module

Requirements:
- Export \`repositoryName\`: the \`repositoryName\` in \`prismic.config.json\`, unless an environment variable selects an environment.
- Export \`createClient()\`: a Prismic client for the repository that uses the \`routes\` in \`prismic.config.json\`, so documents resolve to URLs.

Reference:
${fence(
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
)}

### 3. Slice components map

Requirements:
- One module exports a map from each slice's ID to the component that renders it. Pages and the slice simulator render slice zones with it.
- It starts empty. Later CLI output tells you which components to add.

Reference:
${fence(
	"ts",
	`
export const components = {};
`,
	"slices/index.ts",
)}

### 4. Previews

Requirements:
- A preview route (reference: \`GET /api/preview\`). Prismic opens it with \`token\` and \`documentId\` query parameters. It sets the \`io.prismic.preview\` cookie to the token (\`Path=/; SameSite=None; Secure\`, not \`HttpOnly\`, no expiry), resolves the URL with \`client.resolvePreviewURL({ previewToken, documentID, defaultURL: "/" })\`, and redirects there (307). If that throws (expired token), redirect to \`/\` instead of failing.
- An exit preview route (reference: \`GET /api/exit-preview\`). It deletes the cookie (same \`Path\`, \`SameSite\`, and \`Secure\`) and answers 200 with \`Cache-Control: no-store\`.
- Pages fetch content with the cookie's value as the ref (\`{ ref }\`) when it is set, and never cache previewed content as published content.
- The Prismic toolbar script on every page: \`https://static.cdn.prismic.io/prismic.js?new=true&repo=<repositoryName>\`. It shows the preview bar and lets editors leave the preview. It fires \`prismicPreviewUpdate\` and \`prismicPreviewEnd\` on \`window\`, and reloads the page unless you call \`preventDefault()\`.
- Live editing in the Page Builder uses the preview route and the toolbar, not the slice simulator. After each save, the Page Builder reloads the site in an iframe through the preview route with a new token.
- The Page Builder loads previewed pages and the preview route in an iframe from \`https://*.prismic.io\`. Allow it: send \`Content-Security-Policy: frame-ancestors 'self' https://*.prismic.io\` and no \`X-Frame-Options: DENY\` (some frameworks, like Django, deny framing by default).
- Details: \`prismic docs view integrate#previews\`.

Reference:
${fence(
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
)}

${fence(
	"ts",
	`
import { exitPreview } from "@prismicio/next";

export function GET() {
  return exitPreview();
}
`,
	"app/api/exit-preview/route.ts",
)}

Add the lines marked + to the root layout, keeping what is already there:
${fence(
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
)}

### 5. Slice simulator

Requirements:
- A page (reference: \`/slice-simulator\`) that renders the slices Prismic sends it with the slice components map, so editors see slices while they model them.
- Only the Type Builder's slice previews use it. Page-level live editing in the Page Builder uses the preview route (see Previews).
- The Type Builder loads it in an iframe from \`https://*.prismic.io\`, so allow that origin to frame it (see Previews).
- Without an official integration, build it with \`@prismicio/simulator\` (\`SimulatorManager\` from \`@prismicio/simulator/kit\`) and \`lz-string\`. Protocol, required DOM classes, and a vanilla JavaScript client: \`prismic docs view integrate#slice-simulator\`.

Reference:
${fence(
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
)}

Next.js only: with Cache Components, the page reads \`searchParams\`, so give it a loading boundary:
${fence(
	"tsx",
	`
export default function Loading() {
  return null;
}
`,
	"app/slice-simulator/loading.tsx",
)}

### 6. Caching and content updates

Requirements:
- If the framework caches or statically builds pages, cache Prismic content for as long as possible and tag it with the documents it shows.
- A server-rendered website with no data cache needs no webhook route. Otherwise, add a webhook route (reference: \`POST /api/revalidate\`) that Prismic calls when content is published. It invalidates the cache of the changed documents, so published changes appear without a rebuild.
- Once the website is deployed, register the route: \`prismic webhook create https://<your-domain>/api/revalidate\`.
- Marketing websites are usually best as static output. Previews and the slice simulator still need a small runtime, and a static website's webhook is a deploy hook that rebuilds it: \`prismic docs view integrate#static-websites\`.

Reference (Next.js only: pages tag their data with \`cacheTagPrismicPages()\`; see the page references the CLI prints for page types):
${fence(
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
)}

### 7. Register the development URLs with Prismic

Run these with the dev server's port and the paths you chose (the reference, Next.js, uses port 3000):
${fence(
	"sh",
	`
npx prismic preview add http://localhost:<port>/api/preview --name Development
npx prismic preview set-simulator http://localhost:<port>/slice-simulator
`,
)}

The first time the user opens a slice preview in the Type Builder, Prismic asks for the simulator URL ("Set up your local simulator", prefilled with \`http://localhost:3000/slice-simulator\`), even when \`prismic preview set-simulator\` set a different URL. Tell the user to enter their simulator URL there (such as \`http://localhost:<port>/slice-simulator\`) and click Connect.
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

function sliceSpec(model: SharedSliceModel): string {
	const name = pascalCase(model.name);
	if (!hasFields(model)) {
		return `The slice has no fields yet. Later commands that add fields print the full component. If you are still building the model, write the component when it is done.`;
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

export function sliceCreatedReference(model: SharedSliceModel): string {
	return `
## Write the "${model.name}" slice component (id: \`${model.id}\`)

${sliceSpec(model)}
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

${sliceSpec(after)}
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

export function pageReference(model: DynamicCustomTypeModel, routePath: string): string {
	const { path, code } = pageFile(model, routePath);
	const fields = Object.entries(model.json)
		.map(
			([tab, tabFields]) =>
				`- Tab "${tab}"\n${fieldList(tabFields as Fields, "page.data").replace(/^/gm, "  ")}`,
		)
		.join("\n");
	return `
## Write the page for the "${model.label ?? model.id}" page type (id: \`${model.id}\`)

Requirements:
- Serve the type's documents at its route, \`${routePath}\` (from \`prismic.config.json\`; edit it there to change the URL, and keep the two in sync).
- Fetch the document with the Prismic client, ${model.repeatable ? `by its UID (\`getByUID("${model.id}", uid)\`)` : `as a singleton (\`getSingle("${model.id}")\`)`}, with the preview ref when previewing. Answer 404 when it does not exist. (Next.js only: in the reference, the page reads the preview cookie and then streams, so an unknown ${model.repeatable ? "UID" : "page"} renders the not-found page with HTTP status 200. That is a known Cache Components limit.)
- Render its slice zone with the slice components map, and its other fields.
- If the framework caches or prebuilds pages: cache the content for as long as possible, tag it with the document so the webhook route can invalidate it, and don't cache previewed content.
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
): string | undefined {
	const fieldsOf = (model: DynamicCustomTypeModel): Fields =>
		Object.assign({}, ...Object.values(model.json));
	const lines = diffFields(
		fieldsOf(before),
		fieldsOf(after),
		after.format === "page" ? "page.data" : "document.data",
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

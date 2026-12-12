/* oxlint-disable typescript/no-explicit-any -- tool input and models are untyped JSON */
// The tools agents use to integrate Prismic: setup, model, docs, settings, draft. The MCP server
// (`server.ts`) serves them; the CLI calls them through it and prints the same text. Guidance,
// references, the kitchen-sink page, and their git history come from the docs repository
// (PRISMIC_AGENTS_DIR, its `agents/` folder).
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import type { DynamicCustomTypeModel, SharedSliceModel } from "@prismicio/types-internal";

import {
	addPreview,
	bulkUpdateModels,
	createDraftPreviewToken,
	createWebhook,
	getCoreDocument,
	getCoreDocumentData,
	getDocsIndex,
	getDocsPageContent,
	getPreviews,
	getSimulatorUrl,
	getWebhooks,
	saveDocumentDraft,
	setDocumentDraftStatus,
	setSimulatorUrl,
} from "../lib/prismic/client";
import { canonicalizeCustomType, canonicalizeSlice, getRemoteModels } from "../lib/prismic/models";
import { schema, typescript } from "./schema";

type Args = Record<string, any>;
type Context = { token: string; host: string; docsHost?: string };
type Tool = {
	name: string;
	description: string;
	inputSchema: object;
	run: (args: Args, ctx: Context) => Promise<string>;
};

const AGENTS = process.env.PRISMIC_AGENTS_DIR ?? "../prismic-docs-v4/agents";
const ALIASES: Record<string, string> = {
	nextjs: "next",
	nuxtjs: "nuxt",
	svelte: "sveltekit",
	golang: "go",
	ror: "rails",
	rubyonrails: "rails",
};
const git = (...args: string[]) =>
	execFileSync("git", args, { cwd: AGENTS, encoding: "utf8", maxBuffer: 1 << 24 });
const read = (path: string) => readFileSync(join(AGENTS, path), "utf8").trim();
const walk = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) =>
		statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)],
	);
const stacks = () => readdirSync(join(AGENTS, "references"));
const findStack = (name = "") => {
	const key = name.toLowerCase().replace(/[^a-z]/g, "");
	return stacks().find((stack) => stack === (ALIASES[key] ?? key));
};
/** What a stack's recommendations are made of: its reference, the guide, and the kitchen-sink page. */
const scope = (stack: string) => [`references/${stack}`, "guide.md", "kitchen-sink.md"];
const version = (stack: string) =>
	`${stack}@${git("log", "-1", "--format=%h", "--", ...scope(stack)).trim()}`;

const file = (path: string, body: string) =>
	`File \`${path}\`:\n\`\`\`\`${path.split(".").pop()}\n${body.trimEnd()}\n\`\`\`\``;
const json = (value: unknown) => JSON.stringify(value, null, "\t");
const modelFiles = ({
	customTypes,
	slices,
}: {
	customTypes: DynamicCustomTypeModel[];
	slices: SharedSliceModel[];
}) => [
	...customTypes.map((m) => file(`.prismic/types/${m.id}.json`, json(canonicalizeCustomType(m)))),
	...slices.map((m) => file(`.prismic/slices/${m.id}.json`, json(canonicalizeSlice(m)))),
];
/** Prismic's default route for a page type. */
const routePath = ({ id, repeatable }: DynamicCustomTypeModel) =>
	repeatable
		? id === "page"
			? "/:uid"
			: `/${id.replaceAll("_", "-")}/:uid`
		: id === "homepage"
			? "/"
			: `/${id.replaceAll("_", "-")}`;

function reference(stack: string): string {
	const root = join(AGENTS, "references", stack);
	const files = walk(root).map((path) => ({
		path: relative(root, path),
		body: readFileSync(path, "utf8"),
	}));
	const readme = files.find((f) => f.path === "README.md")!.body.trim();
	return [
		`# Reference: ${readme.replace(/^# /, "")}`,
		...files.filter((f) => f.path !== "README.md").map((f) => file(f.path, f.body)),
	].join("\n\n");
}

/** A reference's commits since a version, oldest first, with diffs. */
function changes(spec: string): string {
	const [stack = "", since = ""] = spec.split("@");
	if (!stacks().includes(stack) || !/^[0-9a-f]{4,40}$/.test(since))
		return `Pass \`changes/<stack>@<version>\`, like \`changes/next@1a2b3c4\`. Stacks: ${stacks().join(", ")}.`;
	try {
		git("merge-base", "--is-ancestor", since, "HEAD");
	} catch {
		return `\`${since}\` isn't a version of the recommendations (the current one is \`${version(stack)}\`). Compare the project with \`setup\`'s reference for ${stack} instead.`;
	}
	const log = git(
		"log",
		"--reverse",
		"-p",
		"--format=commit %h%n%n%B",
		`${since}..HEAD`,
		"--",
		...scope(stack),
	)
		.replace(/^(Co-Authored-By|Claude-Session|Signed-off-by):.*\n/gim, "")
		.trim();
	return log
		? `# Changes since ${spec} (oldest first; current: \`${version(stack)}\`)\n\nPaths are relative to the docs repository; \`agents/references/${stack}/\` is the reference.\n\n${log}`
		: `\`${spec}\` is current: nothing to change.`;
}

/** A Markdown section by heading slug, up to the next heading of the same or higher level. */
function section(markdown: string, anchor: string): string | undefined {
	const lines = markdown.split("\n");
	const slug = (text: string) =>
		text
			.toLowerCase()
			.replace(/[^\w\s-]/g, "")
			.trim()
			.replace(/\s+/g, "-");
	const start = lines.findIndex(
		(line) => /^#{1,6}\s/.test(line) && slug(line.replace(/^#+\s+/, "")) === anchor,
	);
	if (start < 0) return undefined;
	const level = lines[start]!.match(/^#+/)![0].length;
	const end = lines.findIndex((line, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(line));
	return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

/** Replaces `find` in every string of a document's data, and counts the replacements. */
function replaceText(value: unknown, find: string, replace: string, count: { n: number }): unknown {
	if (typeof value === "string")
		return value
			.split(find)
			.map((part, i) => (i ? (count.n++, replace + part) : part))
			.join("");
	if (Array.isArray(value)) return value.map((item) => replaceText(item, find, replace, count));
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([k, v]) => [k, replaceText(v, find, replace, count)]),
		);
	return value;
}

const repository = {
	type: "string",
	description: "The repository's domain, like `my-repo` (or an environment's domain)",
};
const object = (properties: object, required: string[] = []) => ({
	type: "object",
	properties,
	required,
});
const api = (repo: string, ctx: Context) => ({
	repo,
	host: ctx.host,
	getToken: async () => ctx.token,
});

export const tools: Tool[] = [
	{
		name: "setup",
		description:
			"Start here to integrate Prismic into a website. Returns the files to write (`prismic.config.json`, the models, a reference integration for the stack) and the steps.",
		inputSchema: object(
			{
				repository,
				stack: {
					type: "string",
					description:
						"The project's framework or language, like nextjs, nuxt, sveltekit, astro, django, flask, rails, laravel, hugo, zola, go",
				},
			},
			["repository"],
		),
		async run({ repository: repo, stack }, ctx) {
			const models = await getRemoteModels(api(repo, ctx));
			const found = findStack(stack);
			const routes = models.customTypes
				.filter((m) => m.format === "page")
				.map((m) => ({ type: m.id, path: routePath(m) }))
				.sort((a, b) => a.type.localeCompare(b.type));
			const config = {
				repositoryName: repo,
				routes,
				...(found && { recommendations: version(found) }),
			};
			const generic = found
				? []
				: [
						`# No reference for ${stack ?? "this stack"}\n\nBuild the integration in the project's own framework and language from \`docs\` \`integrate\`, below. References for ${stacks().join(", ")} show the same design in other stacks.`,
						await getDocsPageContent("integrate", { host: ctx.docsHost }),
					];
			return [
				"# Files to write",
				"`.prismic/` holds copies of the repository's models (keep them in sync with `model`); commit them. Keep `recommendations` in `prismic.config.json`: it records the reference version.",
				file("prismic.config.json", json(config)),
				...modelFiles(models),
				...(found ? [reference(found)] : generic),
				read("guide.md"),
			].join("\n\n");
		},
	},
	{
		name: "model",
		description:
			"List, save (create or update), or delete the repository's slices and types, or get their types: `types` as self-contained TypeScript, `schema` as JSON Schema for other typed languages. `save` takes the full model JSON, as in `.prismic/slices/*.json` or `.prismic/types/*.json`. To add a slice to a page, save the slice, then save the type with the slice in its slice zone's `choices`.",
		inputSchema: object(
			{
				repository,
				action: { type: "string", enum: ["list", "save", "delete", "types", "schema"] },
				kind: { type: "string", enum: ["slice", "type"], description: "With `save` and `delete`" },
				model: { type: "object", description: "With `save`: the full model JSON" },
				id: { type: "string", description: "With `delete`: the model's ID" },
			},
			["repository", "action"],
		),
		async run({ repository: repo, action, kind, model, id }, ctx) {
			const config = api(repo, ctx);
			const remote = await getRemoteModels(config);
			if (action === "list")
				return modelFiles(remote).join("\n\n") || "The repository has no models.";
			if (action === "types")
				return `TypeScript types of the documents and slices, with no imports.\n\n${file("prismic.types.ts", typescript(schema(remote)))}`;
			if (action === "schema")
				return `JSON Schema of the documents and slices: generate types from it, or write equivalent ones.\n\n${file("prismic.schema.json", JSON.stringify(schema(remote)))}`;
			const folder = kind === "slice" ? "slices" : "types";
			const prefix = kind === "slice" ? "SLICE" : "CUSTOM_TYPE";
			const all: { id: string; format?: string }[] =
				kind === "slice" ? remote.slices : remote.customTypes;
			const after =
				"Then update the code (slice components and their map, page routes), regenerate the types (`types` or `schema`) if the project has them, and verify again the items of step 4 the change touches.";
			if (action === "delete") {
				if (!all.some((m) => m.id === id)) return `No ${kind} \`${id}\` in the repository.`;
				await bulkUpdateModels(
					[{ type: `${prefix}_DELETE`, id, payload: { id } } as never],
					config,
				);
				return `Deleted ${kind} \`${id}\`. Delete \`.prismic/${folder}/${id}.json\` and its route, if any. ${after}`;
			}
			if (!model?.id) return "Pass `model`: the full model JSON, with its `id`.";
			const before = all.find((m) => m.id === model.id);
			await bulkUpdateModels(
				[
					{
						type: `${prefix}_${before ? "UPDATE" : "INSERT"}`,
						id: model.id,
						payload: model,
					} as never,
				],
				config,
			);
			const saved =
				kind === "slice"
					? canonicalizeSlice(model as never)
					: canonicalizeCustomType(model as never);
			const route =
				kind === "type" && model.format === "page" && before?.format !== "page"
					? `Add \`{ "type": "${model.id}", "path": "${routePath(model as never)}" }\` to \`routes\` in \`prismic.config.json\`.`
					: "";
			return [
				`Saved ${kind} \`${model.id}\` (${before ? "updated" : "created"}). Write:`,
				file(`.prismic/${folder}/${model.id}.json`, json(saved)),
				route,
				after,
			]
				.filter(Boolean)
				.join("\n\n");
		},
	},
	{
		name: "docs",
		description:
			"Read Prismic's documentation as Markdown. Without `path`, lists the pages. `integrate` describes an integration in any language; `kitchen-sink` is the rendering conformance test; `changes/<recommendations>` lists a reference's changes since that version, with diffs.",
		inputSchema: object({
			path: {
				type: "string",
				description: "A page path, optionally with #anchor, like `integrate#previews`",
			},
		}),
		async run({ path }, ctx) {
			if (!path)
				return (await getDocsIndex({ host: ctx.docsHost }))
					.map((page) => `- \`${page.path}\`: ${page.title}`)
					.join("\n");
			if (path === "kitchen-sink") return read("kitchen-sink.md");
			if (path.startsWith("changes/")) return changes(path.slice(8));
			const [page = "", anchor] = path.split("#");
			const markdown = await getDocsPageContent(page, { host: ctx.docsHost });
			return anchor ? (section(markdown, anchor) ?? `No #${anchor} in \`${page}\`.`) : markdown;
		},
	},
	{
		name: "settings",
		description:
			"Register the site's URLs with the repository, and show them: the preview route (the Page Builder opens it), the slice simulator (the Type Builder frames it), and a publish webhook.",
		inputSchema: object(
			{
				repository,
				preview_url: { type: "string", description: "Like http://localhost:3000/preview" },
				simulator_url: { type: "string" },
				webhook_url: { type: "string" },
				webhook_secret: { type: "string" },
			},
			["repository"],
		),
		async run({ repository: repo, preview_url, simulator_url, webhook_url, webhook_secret }, ctx) {
			const config = api(repo, ctx);
			if (preview_url && !(await getPreviews(config)).results.some((p) => p.url === preview_url)) {
				const url = new URL(preview_url);
				await addPreview(
					{ name: `Development ${url.host}`, websiteURL: url.origin, resolverPath: url.pathname },
					config,
				);
			}
			if (simulator_url) await setSimulatorUrl(simulator_url, config);
			if (webhook_url && !(await getWebhooks(config)).some((w) => w.config.url === webhook_url)) {
				const off = {
					releasesCreated: false,
					releasesUpdated: false,
					tagsCreated: false,
					tagsDeleted: false,
				};
				await createWebhook(
					{
						name: null,
						url: webhook_url,
						secret: webhook_secret ?? null,
						documentsPublished: true,
						documentsUnpublished: true,
						...off,
					},
					config,
				);
			}
			const [previews, simulator, webhooks] = await Promise.all([
				getPreviews(config),
				getSimulatorUrl(config),
				getWebhooks(config),
			]);
			return [
				`Preview URLs: ${previews.results.map((p) => p.url).join(", ") || "none"}`,
				`Slice simulator URL: ${simulator.simulator_url ?? "none"}`,
				`Publish webhooks: ${
					webhooks
						.filter((w) => w.config.active)
						.map((w) => w.config.url)
						.join(", ") || "none"
				}`,
			].join("\n");
		},
	},
	{
		name: "draft",
		description:
			"Save, preview, publish, or discard a document's draft, for test content. `save` copies the latest version, replaces `find` with `replace` in its texts, and saves it as the draft. `preview` returns the preview URL Prismic would open.",
		inputSchema: object(
			{
				repository,
				document_id: { type: "string" },
				action: { type: "string", enum: ["save", "preview", "publish", "discard"] },
				find: { type: "string" },
				replace: { type: "string" },
			},
			["repository", "document_id", "action"],
		),
		async run({ repository: repo, document_id: id, action, find, replace }, ctx) {
			const config = api(repo, ctx);
			const { versions, tags = [] } = await getCoreDocument(id, config);
			const draft = versions.find((v) => v.status === "unclassified");
			const published = versions.find((v) => v.status === "published");
			const latest = draft ?? published;
			if (!latest) return `Document ${id} has no draft and no published version.`;
			if (action === "save") {
				if (!find || replace === undefined) return "Pass `find` and `replace`.";
				const count = { n: 0 };
				const data = replaceText(
					await getCoreDocumentData(latest.version_id, config),
					find,
					replace,
					count,
				) as Record<string, unknown>;
				if (!count.n)
					return `\`${find}\` isn't in the ${draft ? "draft" : "published version"} of ${id}.`;
				await saveDocumentDraft(
					{ id, baseVersionId: (published ?? latest).version_id, data, tags },
					config,
				);
				return `Saved the draft of ${id}: ${count.n} replacement(s). Nothing is published.`;
			}
			if (action === "publish" || action === "discard") {
				if (!draft) return `Document ${id} has no draft.`;
				await setDocumentDraftStatus(id, action === "publish" ? "published" : "archived", config);
				return `${action === "publish" ? "Published" : "Discarded"} the draft of ${id}.`;
			}
			const previews = (await getPreviews(config)).results;
			if (!previews.length)
				return "No preview URL is registered: register your preview route with `settings` first.";
			const urls = await Promise.all(
				previews.map(async (preview) => {
					const url = new URL(preview.url);
					url.searchParams.set(
						"token",
						await createDraftPreviewToken(
							{ previewId: preview.id, documentId: id, versionId: latest.version_id },
							config,
						),
					);
					url.searchParams.set("documentId", id);
					return url.href;
				}),
			);
			return `Preview of the ${draft ? "draft" : "published version (no draft)"} of ${id}:\n${urls.join("\n")}`;
		},
	},
];

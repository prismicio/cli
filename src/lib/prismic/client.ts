import type { DynamicCustomTypeModel, SharedSliceModel } from "@prismicio/types-internal";
import * as z from "zod/mini";

import { env } from "../../env";
import { BadRequestError, request, UnknownRequestError, type RequestOptions } from "../request";
import { isSubdomain } from "../url";

type Config = {
	getToken: () => Promise<string | undefined>;
	host: string;
	onUnauthorized?: RequestOptions["onUnauthorized"];
};

type RepositoryConfig = Config & { repo: string };

const SessionSchema = z.union([
	z.object({ type: z.literal("USER"), email: z.string(), shortId: z.string() }),
	z.object({ type: z.literal("Machine2Machine"), domain: z.string(), appName: z.string() }),
]);

export async function validateToken(
	token: string | undefined,
	config: { host: string },
): Promise<z.infer<typeof SessionSchema>> {
	const url = new URL("validate", getAuthServiceUrl(config.host));
	return request(url, {
		headers: token ? { Authorization: `Bearer ${token}` } : undefined,
		schema: SessionSchema,
	});
}

function getAuthServiceUrl(host: string): URL {
	return new URL(`https://auth.${host}/`);
}

const GuestSchema = z.object({
	access_token: z.string(),
	refresh_token: z.string(),
	expires_in: z.number(),
	client_id: z.string(),
	claim_url: z.string(),
	disables_at: z.string(),
	deletes_at: z.string(),
});

export async function createGuest(config: { apiUrl: URL }): Promise<z.infer<typeof GuestSchema>> {
	const url = new URL("authentication/guest", config.apiUrl);
	return request(url, {
		method: "POST",
		// The caller holds the credentials lock, which other commands wait on.
		signal: AbortSignal.timeout(10_000),
		schema: GuestSchema,
		unknownErrorMessage: "Failed to start a guest account",
	});
}

const ProfileSchema = z.object({
	email: z.string(),
	shortId: z.string(),
	intercomHash: z.string(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export async function getUserProfile(config: Config): Promise<Profile> {
	const url = new URL("user/profile", getUserServiceUrl(config.host));
	return request(url, {
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		schema: ProfileSchema,
		unknownErrorMessage: "Failed to load your profile",
	});
}

export async function isGuestClaimed(config: { token: string; apiUrl: URL }): Promise<boolean> {
	const url = new URL("user/profile", config.apiUrl);
	const profile = await request(url, {
		headers: { Authorization: `Bearer ${config.token}` },
		schema: z.object({ guest: z.optional(z.object({ status: z.string() })) }),
	});
	return profile.guest?.status === "claimed";
}

function getUserServiceUrl(host: string): URL {
	return new URL(`https://api.internal.${host}/`);
}

export type CustomTypesConfig = RepositoryConfig & { releaseId?: string };

export async function getCustomTypes(config: CustomTypesConfig): Promise<DynamicCustomTypeModel[]> {
	const url = new URL("customtypes", getCustomTypesServiceUrl(config.host));
	if (config.releaseId) url.searchParams.set("release", config.releaseId);
	return request<DynamicCustomTypeModel[]>(url, {
		headers: await getRepositoryHeaders(config),
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
	});
}

export async function getSlices(config: CustomTypesConfig): Promise<SharedSliceModel[]> {
	const url = new URL("slices", getCustomTypesServiceUrl(config.host));
	if (config.releaseId) url.searchParams.set("release", config.releaseId);
	return request<SharedSliceModel[]>(url, {
		headers: await getRepositoryHeaders(config),
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
	});
}

export type BulkModelChange = {
	type: `${"CUSTOM_TYPE" | "SLICE"}_${"INSERT" | "UPDATE" | "DELETE"}`;
	id: string;
	payload: DynamicCustomTypeModel | SharedSliceModel | { id: string };
};

export async function bulkUpdateModels(
	changes: BulkModelChange[],
	config: CustomTypesConfig,
): Promise<void> {
	const url = new URL("bulk-update", getCustomTypesServiceUrl(config.host));
	if (config.releaseId) url.searchParams.set("release", config.releaseId);
	await request(url, {
		method: "POST",
		json: { changes },
		headers: await getRepositoryHeaders(config),
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to update models",
	});
}

function getCustomTypesServiceUrl(host: string): URL {
	return new URL(`https://customtypes.${host}/`);
}

const PreviewSchema = z.object({
	id: z.string(),
	label: z.string(),
	url: z.string(),
});

export type Preview = z.infer<typeof PreviewSchema>;

export async function getPreviews(config: RepositoryConfig): Promise<{ results: Preview[] }> {
	const url = new URL(
		"core/repository/preview_configs",
		getRepositoryDomainUrl(config.repo, config.host),
	);
	return request(url, {
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		schema: z.object({ results: z.array(PreviewSchema) }),
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to load previews",
	});
}

export async function addPreview(
	previewConfig: {
		name: string;
		websiteURL: string;
		resolverPath: string | undefined;
	},
	config: RepositoryConfig,
): Promise<void> {
	const url = new URL("previews/new", getRepositoryDomainUrl(config.repo, config.host));
	await request(url, {
		method: "POST",
		json: {
			name: previewConfig.name,
			websiteURL: previewConfig.websiteURL,
			resolverPath: previewConfig.resolverPath,
		},
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to add preview",
	});
}

export async function getSimulatorUrl(
	config: RepositoryConfig,
): Promise<{ simulator_url?: string }> {
	const url = new URL("core/repository", getRepositoryDomainUrl(config.repo, config.host));
	return request(url, {
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		schema: z.object({ simulator_url: z.optional(z.string()) }),
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to load simulator URL",
	});
}

export async function setSimulatorUrl(
	simulatorUrl: string,
	config: RepositoryConfig,
): Promise<void> {
	const url = new URL("core/repository", getRepositoryDomainUrl(config.repo, config.host));
	await request(url, {
		method: "PATCH",
		json: { simulator_url: simulatorUrl },
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to set simulator URL",
	});
}

const DocumentVersionSchema = z.looseObject({ version_id: z.string(), status: z.string() });

/** A document's versions and tags, from the Core API. */
export async function getCoreDocument(
	id: string,
	config: RepositoryConfig,
): Promise<{ versions: { version_id: string; status: string }[]; tags?: string[] }> {
	const url = new URL(
		`core/documents/${encodeURIComponent(id)}`,
		getRepositoryDomainUrl(config.repo, config.host),
	);
	return request(url, {
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		schema: z.looseObject({
			versions: z.array(DocumentVersionSchema),
			tags: z.optional(z.array(z.string())),
		}),
		notFoundMessage: `Document not found: ${id}`,
	});
}

/** A document version's data, in the Core API's shape. */
export async function getCoreDocumentData(
	versionId: string,
	config: RepositoryConfig,
): Promise<Record<string, unknown>> {
	const url = new URL(
		`core/documents/data/${encodeURIComponent(versionId)}`,
		getRepositoryDomainUrl(config.repo, config.host),
	);
	return request(url, {
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		schema: z.record(z.string(), z.unknown()),
		notFoundMessage: `Document version not found: ${versionId}`,
	});
}

/** Saves a document's draft. The published version doesn't change until the draft is published. */
export async function saveDocumentDraft(
	args: { id: string; baseVersionId: string; data: Record<string, unknown>; tags: string[] },
	config: RepositoryConfig,
): Promise<void> {
	const url = new URL(
		`core/documents/${encodeURIComponent(args.id)}/draft`,
		getRepositoryDomainUrl(config.repo, config.host),
	);
	url.searchParams.set("base_version_id", args.baseVersionId);
	await request(url, {
		method: "PUT",
		json: { integration_field_ids: [], tags: args.tags, data: args.data },
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Document not found: ${args.id}`,
		unknownErrorMessage: "Failed to save the document's draft",
	});
}

/** Publishes a document's draft, or discards it (`archived`). */
export async function setDocumentDraftStatus(
	id: string,
	status: "published" | "archived",
	config: RepositoryConfig,
): Promise<void> {
	const url = new URL(
		`core/documents/${encodeURIComponent(id)}/draft`,
		getRepositoryDomainUrl(config.repo, config.host),
	);
	await request(url, {
		method: "PATCH",
		json: { status },
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Document not found: ${id}`,
		unknownErrorMessage: `Failed to set the document's draft to ${status}`,
	});
}

/** A preview token for a document's current draft, as the Page Builder's preview button makes one. */
export async function createDraftPreviewToken(
	args: { previewId: string; documentId: string; versionId: string },
	config: RepositoryConfig,
): Promise<string> {
	const url = new URL("previews/session/draft", getRepositoryDomainUrl(config.repo, config.host));
	url.searchParams.set("previewId", args.previewId);
	url.searchParams.set("document", args.documentId);
	url.searchParams.set("version", args.versionId);
	const response = await fetch(url, {
		redirect: "manual",
		headers: { Authorization: `Bearer ${await config.getToken()}`, "User-Agent": "prismic-cli" },
	});
	const location = response.headers.get("location");
	const token = location && new URL(location).searchParams.get("token");
	if (!token) throw new Error(`Failed to create a preview session: HTTP ${response.status}`);
	return token;
}

const WebhookTriggersSchema = z.object({
	documentsPublished: z.boolean(),
	documentsUnpublished: z.boolean(),
	releasesCreated: z.boolean(),
	releasesUpdated: z.boolean(),
	tagsCreated: z.boolean(),
	tagsDeleted: z.boolean(),
});

const WebhookSchema = z.object({
	config: z.extend(WebhookTriggersSchema, {
		_id: z.string(),
		url: z.string(),
		active: z.boolean(),
		name: z.nullable(z.string()),
		secret: z.nullable(z.string()),
		headers: z.record(z.string(), z.string()),
	}),
});
type Webhook = z.infer<typeof WebhookSchema>;

export async function getWebhooks(config: RepositoryConfig): Promise<Webhook[]> {
	const url = new URL("app/settings/webhooks", getRepositoryDomainUrl(config.repo, config.host));
	return request(url, {
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		schema: z.array(WebhookSchema),
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to load webhooks",
	});
}

export async function createWebhook(
	webhookConfig: Omit<Webhook["config"], "_id" | "active" | "headers">,
	config: RepositoryConfig,
): Promise<void> {
	const body = toWebhookFormData({ ...webhookConfig, active: true, headers: {} });
	const url = new URL(
		"app/settings/webhooks/create",
		getRepositoryDomainUrl(config.repo, config.host),
	);
	await request(url, {
		method: "POST",
		body,
		headers: { Authorization: `Bearer ${await config.getToken()}` },
		onUnauthorized: config.onUnauthorized,
		notFoundMessage: `Repository "${config.repo}" not found on ${config.host}.`,
		unknownErrorMessage: "Failed to create webhook",
	});
}

function toWebhookFormData(webhookConfig: Omit<Webhook["config"], "_id">): FormData {
	const body = new FormData();
	body.set("url", webhookConfig.url);
	body.set("name", webhookConfig.name ?? "");
	body.set("secret", webhookConfig.secret ?? "");
	body.set("headers", JSON.stringify(webhookConfig.headers ?? {}));
	body.set("active", webhookConfig.active ? "on" : "off");
	body.set("documentsPublished", webhookConfig.documentsPublished.toString());
	body.set("documentsUnpublished", webhookConfig.documentsUnpublished.toString());
	body.set("releasesCreated", webhookConfig.releasesCreated.toString());
	body.set("releasesUpdated", webhookConfig.releasesUpdated.toString());
	body.set("tagsCreated", webhookConfig.tagsCreated.toString());
	body.set("tagsDeleted", webhookConfig.tagsDeleted.toString());
	return body;
}

function getRepositoryDomainUrl(repo: string, host: string): URL {
	return new URL(`https://${getRepositoryDomain(repo)}.${host}/`);
}

async function getRepositoryHeaders(config: RepositoryConfig): Promise<Record<string, string>> {
	const repository = getRepositoryDomain(config.repo);
	return { Authorization: `Bearer ${await config.getToken()}`, repository };
}

// A value that isn't a subdomain, such as a list of names, can't go in a URL
// or a header.
function getRepositoryDomain(repo: string): string {
	if (!isSubdomain(repo)) throw new InvalidRepositoryDomainError(repo);
	return repo;
}

class InvalidRepositoryDomainError extends Error {
	name = "InvalidRepositoryDomainError";

	constructor(repo: string) {
		super(
			`Check your repository domain: ${JSON.stringify(repo)}. Pass one repository domain per command, such as "my-repo".`,
		);
	}
}

const McpToolResultSchema = z.object({
	content: z.array(z.looseObject({ type: z.string(), text: z.optional(z.string()) })),
	isError: z.optional(z.boolean()),
});
type McpToolResult = z.infer<typeof McpToolResultSchema>;

export async function callMcpTool(
	name: string,
	args: unknown,
	config: Config,
): Promise<McpToolResult> {
	return requestMcp("tools/call", { name, arguments: args }, McpToolResultSchema, config);
}

const McpMessageSchema = z.object({
	// JSON-RPC error responses have no result.
	result: z.optional(z.unknown()),
	error: z.optional(z.object({ message: z.string() })),
});

async function requestMcp<T>(
	method: string,
	params: unknown,
	schema: z.ZodMiniType<T>,
	config: Config,
): Promise<T> {
	const id = 1;
	const messageSchema = z.pipe(
		z.transform((body) => (typeof body === "string" ? readSseMessage(body, id) : body)),
		McpMessageSchema,
	);
	const message = await request(getMcpServiceUrl(config.host), {
		method: "POST",
		json: { jsonrpc: "2.0", id, method, params },
		headers: {
			Authorization: `Bearer ${await config.getToken()}`,
			// The MCP server rejects requests that don't accept both.
			Accept: "application/json, text/event-stream",
		},
		onUnauthorized: config.onUnauthorized,
		schema: messageSchema,
	}).catch((error) => {
		if (error instanceof BadRequestError || error instanceof UnknownRequestError) {
			const body = z.safeParse(messageSchema, error.body);
			if (body.data?.error) throw new McpError(body.data.error.message);
		}
		throw error;
	});
	if (message.error) throw new McpError(message.error.message);
	return z.parse(schema, message.result);
}

function readSseMessage(body: string, id: number): unknown {
	return body
		.split(/\r?\n\r?\n/)
		.map((event) => event.split(/\r?\n/).flatMap((line) => line.match(/^data: ?(.*)/s)?.[1] ?? []))
		.filter((data) => data.length > 0)
		.map((data) => JSON.parse(data.join("\n")))
		.find((message) => message?.id === id && !message.method);
}

export class McpError extends Error {
	name = "McpError";
}

function getMcpServiceUrl(host: string): URL {
	return new URL(env.PRISMIC_MCP_URL ?? `https://mcp.${host}/mcp`);
}

// Documentation is only published at prismic.io; the host option exists for
// overrides only.
const DEFAULT_DOCS_HOST = "prismic.io";

type DocsConfig = { host?: string; headers?: Record<string, string> };

const DocsIndexEntrySchema = z.object({
	path: z.string(),
	title: z.string(),
	description: z.optional(z.string()),
});
type DocsIndexEntry = z.infer<typeof DocsIndexEntrySchema>;

export async function getDocsIndex(config: DocsConfig): Promise<DocsIndexEntry[]> {
	const url = new URL("api/index/", getDocsUrl(config.host));
	return request(url, {
		schema: z.array(DocsIndexEntrySchema),
		unknownErrorMessage: "Failed to fetch documentation index",
	});
}

export async function getDocsPageContent(path: string, config: DocsConfig): Promise<string> {
	const url = new URL(path, getDocsUrl(config.host));
	return request(url, {
		headers: { Accept: "text/markdown", ...config.headers },
		schema: z.string(),
		notFoundMessage: `Page not found: ${path}`,
		unknownErrorMessage: "Failed to fetch documentation page",
	});
}

function getDocsUrl(host = DEFAULT_DOCS_HOST): URL {
	return new URL("docs/", host.includes("://") ? new URL(host) : `https://${host}`);
}

/* oxlint-disable typescript/no-explicit-any -- tool input and models are untyped JSON */
// The tools as a stateless MCP server (Streamable HTTP, JSON responses). The bearer token is the
// user's Prismic token. Run: PRISMIC_AGENTS_DIR=<docs repo>/agents PORT=8790 npx tsx src/agent/server.ts
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { tools } from "./tools";

const PORT = Number(process.env.PORT ?? 8790);
const ctx = (token: string) => ({
	token,
	host: process.env.PRISMIC_HOST ?? "prismic.io",
	docsHost: process.env.PRISMIC_DOCS_HOST,
});

async function answer(
	message: { id?: unknown; method: string; params?: any },
	token: string,
): Promise<object> {
	const { method, params } = message;
	if (method === "initialize")
		return {
			protocolVersion: params?.protocolVersion ?? "2025-06-18",
			capabilities: { tools: {} },
			serverInfo: { name: "prismic", version: "1.0.0" },
		};
	if (method === "ping") return {};
	if (method === "tools/list")
		return {
			tools: tools.map(({ name, description, inputSchema }) => ({
				name,
				description,
				inputSchema,
			})),
		};
	if (method !== "tools/call")
		throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
	const tool = tools.find((t) => t.name === params?.name);
	if (!tool) throw Object.assign(new Error(`Unknown tool: ${params?.name}`), { code: -32602 });
	const started = Date.now();
	try {
		const text = await tool.run(params.arguments ?? {}, ctx(token));
		return { content: [{ type: "text", text }] };
	} catch (error) {
		return {
			content: [{ type: "text", text: `Error: ${error instanceof Error ? error.message : error}` }],
			isError: true,
		};
	} finally {
		console.info(
			`${new Date().toISOString()} ${tool.name} ${JSON.stringify(params.arguments ?? {}).slice(0, 200)} ${Date.now() - started}ms`,
		);
	}
}

const server = createServer(async (req, res) => {
	if (!req.url?.startsWith("/mcp")) return void res.writeHead(404).end();
	if (req.method !== "POST") return void res.writeHead(405, { Allow: "POST" }).end();
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	const token =
		req.headers.authorization?.replace(/^Bearer\s+/i, "") || process.env.PRISMIC_TOKEN || "";
	const body = JSON.parse(Buffer.concat(chunks).toString() || "null");
	const replies = (
		await Promise.all(
			[body].flat().map(async (message) => {
				if (message?.id === undefined) return; // a notification
				try {
					return { jsonrpc: "2.0", id: message.id, result: await answer(message, token) };
				} catch (error: any) {
					return {
						jsonrpc: "2.0",
						id: message.id,
						error: { code: error.code ?? -32603, message: error.message },
					};
				}
			}),
		)
	).filter(Boolean);
	if (!replies.length) return void res.writeHead(202).end();
	res
		.writeHead(200, { "Content-Type": "application/json" })
		.end(JSON.stringify(Array.isArray(body) ? replies : replies[0]));
});
server.listen(PORT, () => {
	const { port } = server.address() as AddressInfo;
	console.info(`Prismic MCP server on http://localhost:${port}/mcp`);
});

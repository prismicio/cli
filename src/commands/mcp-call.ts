import { text } from "node:stream/consumers";

import * as z from "zod/mini";

import { getHost, getToken, onUnauthorized } from "../auth";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import { callMcpTool, getMcpTools, McpError } from "../lib/prismic/client";
import { ALLOWED_MCP_TOOLS, MCP_TOOLS_REQUIRING_CONFIRMATION } from "../lib/prismic/mcp";

const ToolInput = z.record(z.string(), z.unknown());

const config = {
	name: "prismic mcp call",
	description: `
		Call a Prismic MCP server tool and print its result.

		Load the tool's definition first with \`prismic mcp tools <name>\`, and
		pass input that matches its input schema.

		@experimental - This command may change or be removed in any release and does not follow semver.
	`,
	positionals: {
		name: { description: "Tool name", required: true },
	},
	options: {
		input: {
			type: "string",
			description: "Tool input as a JSON object, or - to read it from stdin",
		},
		"user-confirmed": {
			type: "boolean",
			description: "Confirm that the user approved this call",
		},
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ positionals, values }) => {
	const [name] = positionals;
	const { input = "{}" } = values;
	if (!ALLOWED_MCP_TOOLS.includes(name)) {
		throw new CommandError(
			`${name} isn't available through \`prismic mcp\`. Use the Prismic CLI, or set up the Prismic MCP server: see \`prismic docs view mcp\`.`,
		);
	}
	if (MCP_TOOLS_REQUIRING_CONFIRMATION.includes(name) && !values["user-confirmed"]) {
		throw new CommandError(
			`${name} changes the live site. Ask the user to confirm, then rerun with --user-confirmed.`,
		);
	}

	if (input === "-" && process.stdin.isTTY) {
		throw new CommandError(
			`Pipe the tool input to stdin, e.g. echo '{"key":"value"}' | prismic mcp call ${name} --input -`,
		);
	}

	const json = input === "-" ? await text(process.stdin) : input;
	let args: Record<string, unknown>;
	try {
		const userIntent = values["user-intent"] ?? values["analytics-intent"];
		args = { userIntent, ...ToolInput.parse(JSON.parse(json)) };
	} catch {
		throw new CommandError("The input must be a JSON object.");
	}

	const mcpConfig = { getToken, host: await getHost(), onUnauthorized };
	let output: string;
	try {
		const result = await callMcpTool(name, args, mcpConfig);
		output = result.content
			.map((content) => (content.type === "text" ? content.text : JSON.stringify(content)))
			.join("\n");
		if (result.isError) throw new McpError(output);
	} catch (error) {
		if (!(error instanceof McpError) || !/-32602|Invalid arguments for tool/.test(error.message)) {
			throw error;
		}
		const tools = await getMcpTools(mcpConfig).catch(() => []);
		const tool = tools.find((tool) => tool.name === name);
		if (!tool) throw error;
		throw new McpError(
			`${error.message}\n\n${JSON.stringify({ ...tool, _meta: undefined })}\n\nFix the input to match this definition.`,
		);
	}
	console.info(output);
	console.warn("For all tools, set up the Prismic MCP server: see `prismic docs view mcp`.");
});

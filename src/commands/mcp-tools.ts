import { getHost, getToken, isGuest, onUnauthorized } from "../auth";
import { detectAgent } from "../lib/ai";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import { getMcpTools } from "../lib/prismic/client";
import { ALLOWED_MCP_TOOLS } from "../lib/prismic/mcp";

const config = {
	name: "prismic mcp tools",
	description: `
		List the Prismic MCP server's tool names that \`prismic mcp\` can call.

		With names, print each tool's definition, with its input JSON schema, as one
		JSON line. Load a tool's definition before you call it.

		@experimental - This command may change or be removed in any release and does not follow semver.
	`,
	positionals: {
		name: { description: "One or more tool names to load", required: false, multiple: true },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ positionals }) => {
	if (!(await isGuest()))
		throw new CommandError(
			"`prismic mcp` works only with a guest account. Help the user set up the Prismic MCP server instead: see `prismic docs view mcp`.",
		);

	const tools = await getMcpTools({ getToken, host: await getHost(), onUnauthorized });
	const modelTools = tools.filter((tool) => ALLOWED_MCP_TOOLS.includes(tool.name));

	if (positionals.length === 0) {
		for (const tool of modelTools) console.info(tool.name);
		console.warn(
			"Load a tool's definition before calling it: prismic mcp tools <name> [<name>...]",
		);
		if (detectAgent()) {
			console.warn(
				"For future sessions, set up the Prismic MCP server: see `prismic docs view mcp`.",
			);
		}
		return;
	}

	const unknown = positionals.filter((name) => !modelTools.some((tool) => tool.name === name));
	if (unknown.length > 0) {
		const messages = unknown.map((name) => {
			if (tools.some((tool) => tool.name === name)) {
				return `${name} isn't available through \`prismic mcp\`.`;
			}
			const words = name.toLowerCase().split(/[_-]/).filter(Boolean);
			const matches = modelTools
				.map((tool) => ({
					name: tool.name,
					score: tool.name
						.split("_")
						.filter((word) => words.some((part) => word.startsWith(part) || part.startsWith(word)))
						.length,
				}))
				.filter((match) => match.score > 0)
				.sort((a, b) => b.score - a.score)
				.slice(0, 5)
				.map((match) => match.name);
			return matches.length > 0
				? `Unknown tool: ${name}. Close matches: ${matches.join(", ")}`
				: `Unknown tool: ${name}`;
		});
		if (messages.some((message) => !message.includes("Close matches"))) {
			messages.push(
				"Use the Prismic CLI, or set up the Prismic MCP server: see `prismic docs view mcp`.",
			);
		}
		throw new CommandError(messages.join("\n"));
	}

	for (const name of new Set(positionals)) {
		const tool = modelTools.find((tool) => tool.name === name);
		console.info(JSON.stringify({ ...tool, _meta: undefined }));
	}
});

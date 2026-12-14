import { getHost, getToken, onUnauthorized } from "../auth";
import { detectAgent } from "../lib/ai";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import { getMcpTools } from "../lib/prismic/client";

const config = {
	name: "prismic mcp tools",
	description: `
		List the names of the Prismic MCP server's tools that \`prismic mcp\` can call.

		With names, print each tool's definition, with its input JSON schema, as one
		JSON line. Load a tool's definition before you call it.

		@experimental - This command may change or be removed in any release and does not follow semver.
	`,
	positionals: {
		name: { description: "One or more tool names to load", required: false, multiple: true },
	},
} satisfies CommandConfig;

export const MCP_TOOLS = [
	"list_custom_types",
	"get_custom_type",
	"list_shared_slices",
	"get_shared_slice",
	"get_field_shapes",
	"list_locales",
	"list_releases",
	"create_release",
	"create_document",
	"get_document",
	"update_documents",
	"replace_document",
	"publish_release",
];

export default createCommand(config, async ({ positionals }) => {
	const tools = await getMcpTools({ getToken, host: await getHost(), onUnauthorized });
	const modelTools = tools.filter((tool) => MCP_TOOLS.includes(tool.name));

	if (positionals.length === 0) {
		for (const tool of modelTools) console.info(tool.name);
		console.warn(
			"Load a tool's definition before calling it: prismic mcp tools <name> [<name>...]",
		);
		if (detectAgent()) {
			console.warn("For future sessions, set up the Prismic MCP server: see `prismic mcp --help`.");
		}
		return;
	}

	const unknown = positionals.filter((name) => !modelTools.some((tool) => tool.name === name));
	if (unknown.length > 0) {
		const messages = unknown.map((name) => {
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
		messages.push("For all tools, set up the Prismic MCP server: see `prismic mcp --help`.");
		throw new CommandError(messages.join("\n"));
	}

	for (const name of new Set(positionals)) {
		const tool = modelTools.find((tool) => tool.name === name);
		console.info(JSON.stringify({ ...tool, _meta: undefined }));
	}
});

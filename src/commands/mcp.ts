import { createCommandRouter } from "../lib/command";
import mcpCall from "./mcp-call";
import mcpTools from "./mcp-tools";

export default createCommandRouter({
	name: "prismic mcp",
	description: `
		Lets coding agents use some of the Prismic MCP server's tools with your CLI
		login when the server isn't available in the session, enough to create and
		edit a first page. If the server's tools are available, use them instead.
		Install the Prismic MCP server for all of its tools:
		https://prismic.io/docs/mcp

		@experimental - This command may change or be removed in any release and does not follow semver.
	`,
	agents: `
		Run \`prismic mcp tools\` to list tool names. Load the definitions of the tools
		you need with \`prismic mcp tools <name> [<name>...]\` before you call them.
		If \`prismic mcp call\` asks for --user-confirmed, pass it only after the user
		explicitly agrees. For anything these tools can't do, use the Prismic CLI where
		it can (see \`prismic --help\`) and the Prismic MCP server for the rest.

		Ask the user to install the Prismic MCP server so the next sessions use its
		tools directly, and help with the setup: https://prismic.io/docs/mcp
		Once it is set up, prefer it over \`prismic mcp call\`. The server loads in
		the next session. Until then, use \`prismic mcp\`.
	`,
	commands: {
		tools: {
			handler: mcpTools,
			description: "List MCP tool names or load tool definitions",
		},
		call: {
			handler: mcpCall,
			description: "Call an MCP tool",
		},
	},
});

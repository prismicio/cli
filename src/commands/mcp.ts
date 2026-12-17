import { createCommandRouter } from "../lib/command";
import mcpCall from "./mcp-call";
import mcpTools from "./mcp-tools";

export default createCommandRouter({
	name: "prismic mcp",
	description: `
		Use some of the Prismic MCP server's tools with a guest account's CLI login.

		For coding agents that can't use the Prismic MCP server's tools in this
		session. If its tools are available, use them instead. With a Prismic
		account, or for all tools, set up the Prismic MCP server: see
		\`prismic docs view mcp\`.

		@experimental - This command may change or be removed in any release and does not follow semver.
	`,
	agents: `
		Run \`prismic mcp tools\` to list tool names. Load the definitions of the tools
		you need with \`prismic mcp tools <name> [<name>...]\` before you call them.
		If \`prismic mcp call\` asks for --user-confirmed, pass it only after the user
		explicitly agrees. For anything else, use the Prismic CLI where it can, or
		the Prismic MCP server.

		Help the user set up the Prismic MCP server so the next sessions use its
		tools directly. Run \`prismic docs view mcp\` for setup steps.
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

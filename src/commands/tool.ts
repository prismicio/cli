import { text } from "node:stream/consumers";

import { tools } from "../agent/tools";
import { getHost, getToken, onUnauthorized } from "../auth";
import { CommandError, createCommand } from "../lib/command";
import { callMcpTool, McpError } from "../lib/prismic/client";

// `prismic <tool> [input]` calls the tool on Prismic's MCP server and prints the same text an MCP
// client gets. It writes no files.
export default function toolCommand(name: string): () => Promise<void> {
	const tool = tools.find((tool) => tool.name === name)!;
	const config = {
		name: `prismic ${name}`,
		description: `${tool.description}\n\nInput, as JSON:\n${JSON.stringify(tool.inputSchema)}`,
		positionals: {
			input: { description: "The input as a JSON object, or - to read it from stdin" },
		},
	};
	return createCommand(config, async ({ positionals: [input = "{}"] }) => {
		let args: unknown;
		try {
			args = JSON.parse(input === "-" ? await text(process.stdin) : input);
		} catch {
			throw new CommandError("The input must be a JSON object.");
		}
		const result = await callMcpTool(name, args, {
			getToken,
			host: await getHost(),
			onUnauthorized,
		});
		const output = result.content
			.map((content) => content.text ?? JSON.stringify(content))
			.join("\n");
		if (result.isError) throw new McpError(output);
		console.info(output);
	});
}

import { spawn } from "node:child_process";
import { once } from "node:events";

import { it } from "./it";

it("prints a tool's text from the MCP server", async ({ expect, prismic, repo }) => {
	const server = spawn("node", ["dist/mcp-server.mjs"], { env: { ...process.env, PORT: "0" } });
	const [line] = await once(server.stdout, "data");
	const url = String(line).match(/http:\S+/)![0];
	try {
		const { stdout, stderr, exitCode } = await prismic(
			"settings",
			[JSON.stringify({ repository: repo })],
			{
				nodeOptions: { env: { PRISMIC_MCP_URL: url } },
			},
		);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain("Preview URLs:");
	} finally {
		server.kill();
	}
});

it("shows a tool's input schema in its help", async ({ expect, prismic }) => {
	const { stdout } = await prismic("model", ["--help"]);
	expect(stdout).toContain('"action"');
});

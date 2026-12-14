import { it } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("mcp", ["tools", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic mcp tools <name");
});

it("lists tool names", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("mcp", ["tools"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout.trim().split("\n").sort()).toEqual([
		"create_document",
		"create_release",
		"delete_releases",
		"get_document",
		"get_field_shapes",
		"list_releases",
		"list_repositories",
		"present_release",
		"publish_release",
		"replace_document",
		"search_documents",
		"update_documents",
	]);
	expect(stderr).toContain("prismic mcp tools <name> [<name>...]");
});

it("points agents to the MCP server setup", async ({ expect, prismic }) => {
	const { stdout: taskId } = await prismic("task-id");
	const args = ["tools", "--task-id", taskId.trim(), "--user-intent", "List MCP tools"];
	const agent = { nodeOptions: { env: { AI_AGENT: "test-agent" } } };
	const { stderr, exitCode } = await prismic("mcp", args, agent);
	expect(exitCode, stderr).toBe(0);
	expect(stderr).toContain(
		"ask the user to install the Prismic MCP server: https://prismic.io/docs/mcp",
	);
});

it("prints the definitions of tools", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("mcp", [
		"tools",
		"list_releases",
		"list_repositories",
	]);
	expect(exitCode, stderr).toBe(0);
	const definitions = stdout
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	expect(definitions).toMatchObject([
		{ name: "list_releases", inputSchema: { properties: { repository: {} } } },
		{ name: "list_repositories" },
	]);
});

it("fails for an unknown tool", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["tools", "unknown_tool"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Unknown tool: unknown_tool");
	expect(stderr).toContain(
		"ask the user to install the Prismic MCP server: https://prismic.io/docs/mcp",
	);
});

it("suggests close matches for an unknown tool", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["tools", "list_release"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("list_releases");
	expect(stderr).not.toContain("Prismic MCP server");
});

it("fails without suggestions for a tool outside the allowlist", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["tools", "archive_documents"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("archive_documents isn't available through `prismic mcp`");
	expect(stderr).not.toContain("publish_release");
	expect(stderr).toContain("Use the Prismic CLI for anything it can do");
	expect(stderr).toContain(
		"ask the user to install the Prismic MCP server: https://prismic.io/docs/mcp",
	);
});

it("rejects a Write API token", async ({ expect, prismic, writeToken }) => {
	const { stderr, exitCode } = await prismic("mcp", ["tools"], {
		nodeOptions: { env: { PRISMIC_TOKEN: writeToken } },
	});
	expect(exitCode).not.toBe(0);
	expect(stderr).toContain("MCP tools can't use a write API token.");
});

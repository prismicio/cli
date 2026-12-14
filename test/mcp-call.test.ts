import { it } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("mcp", ["call", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic mcp call <name> [options]");
});

it("calls a tool", async ({ expect, prismic, repo }) => {
	const input = JSON.stringify({ repository: repo });
	const { stdout, stderr, exitCode } = await prismic("mcp", [
		"call",
		"list_releases",
		"--input",
		input,
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("releases:");
	expect(stdout).not.toContain("Prismic MCP server");
	expect(stderr).toContain(
		"Remind the user to install the Prismic MCP server for full access: https://prismic.io/docs/mcp",
	);
});

it("reads the input from stdin", async ({ expect, prismic, repo }) => {
	const proc = prismic("mcp", ["call", "list_releases", "--input", "-"]);
	proc.process?.stdin?.end(JSON.stringify({ repository: repo }));
	const { stdout, stderr, exitCode } = await proc;
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("releases:");
});

it("rejects input passed as an argument", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["call", "list_releases", "{}"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Unexpected argument");
});

it("prints the tool's definition for invalid input", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["call", "list_releases"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Invalid arguments");
	expect(stderr).toContain('{"name":"list_releases"');
	expect(stderr).toContain("Fix the input to match this definition.");
});

it("refuses a tool outside the allowlist", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["call", "archive_documents"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("archive_documents isn't available through `prismic mcp`.");
	expect(stderr).toContain("Use the Prismic CLI for anything it can do");
	expect(stderr).toContain(
		"ask the user to install the Prismic MCP server: https://prismic.io/docs/mcp",
	);
});

it("refuses publish_release without --user-confirmed", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["call", "publish_release"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Ask the user to confirm, then rerun with --user-confirmed.");
});

it("refuses delete_releases without --user-confirmed", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["call", "delete_releases"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Ask the user to confirm, then rerun with --user-confirmed.");
});

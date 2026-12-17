import { it } from "./it";

const GUEST_PROFILE = { status: 200, body: { guest: { status: "active" } } };

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("mcp", ["call", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic mcp call <name> [options]");
});

it("calls a tool", async ({ expect, prismic, repo, auth0 }) => {
	auth0.respondOnce("/user/profile", GUEST_PROFILE);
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
		"For all tools, set up the Prismic MCP server: see `prismic docs view mcp`",
	);
});

it("reads the input from stdin", async ({ expect, prismic, repo, auth0 }) => {
	auth0.respondOnce("/user/profile", GUEST_PROFILE);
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

it("prints the tool's definition for invalid input", async ({ expect, prismic, auth0 }) => {
	auth0.respondOnce("/user/profile", GUEST_PROFILE);
	const { stderr, exitCode } = await prismic("mcp", ["call", "list_releases"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Invalid arguments");
	expect(stderr).toContain('{"name":"list_releases"');
	expect(stderr).toContain("Fix the input to match this definition.");
});

it("refuses a tool outside the allowlist", async ({ expect, prismic, auth0 }) => {
	auth0.respondOnce("/user/profile", GUEST_PROFILE);
	const { stderr, exitCode } = await prismic("mcp", ["call", "archive_documents"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("archive_documents isn't available through `prismic mcp`.");
	expect(stderr).toContain(
		"Use the Prismic CLI, or set up the Prismic MCP server: see `prismic docs view mcp`",
	);
});

it("refuses publish_release without --user-confirmed", async ({ expect, prismic, auth0 }) => {
	auth0.respondOnce("/user/profile", GUEST_PROFILE);
	const { stderr, exitCode } = await prismic("mcp", ["call", "publish_release"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Ask the user to confirm, then rerun with --user-confirmed.");
});

it("refuses an account that isn't a guest's", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("mcp", ["call", "list_repositories"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("`prismic mcp` works only with a guest account.");
	expect(stderr).toContain("set up the Prismic MCP server instead: see `prismic docs view mcp`");
});

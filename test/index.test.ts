import { mkdir, writeFile } from "node:fs/promises";

import packageJson from "../package.json" with { type: "json" };
import { it } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("", ["--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic <command> [options]");
	expect(stdout).toContain("MODELING");
	expect(stdout).toContain("ROUTES");
	expect(stdout).toContain("PREVIEWS");
	expect(stdout).not.toContain("starter");
});

it("prints help text by default", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("");
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic <command> [options]");
});

it("prints an update notification when a newer version is cached", async ({
	expect,
	home,
	prismic,
}) => {
	const configDir = new URL(".config/prismic/", home);
	await mkdir(configDir, { recursive: true });
	await writeFile(
		new URL("update-notifier.json", configDir),
		JSON.stringify({
			latestKnownVersion: "99.0.0",
			lastUpdateCheckAt: Date.now(),
		}),
	);

	const { stdout, stderr } = await prismic("", ["--version"], {
		nodeOptions: { env: { NO_UPDATE_NOTIFIER: "0" } },
	});

	expect(stdout).toContain(packageJson.version);
	expect(stderr).toContain("Update available");
	expect(stderr).toContain("99.0.0");
});

it("accepts --user-intent and --task-id on every command", async ({ expect, prismic }) => {
	const { stdout: id } = await prismic("task-id");
	const args = ["--user-intent", "Add a blog", "--task-id", id.trim()];
	const leaf = await prismic("docs", ["list", ...args]);
	expect(leaf.exitCode, leaf.stderr).toBe(0);
	const router = await prismic("repo", args);
	expect(router.exitCode, router.stderr).toBe(0);
	expect(router.stdout).toContain("prismic repo <command> [options]");
});

it("accepts --region before or after the command", async ({ expect, prismic }) => {
	const before = await prismic("--region", ["eu", "task-id"]);
	expect(before.exitCode, before.stderr).toBe(0);
	const after = await prismic("task-id", ["--region=eu"]);
	expect(after.exitCode, after.stderr).toBe(0);
	const invalid = await prismic("task-id", ["--region", "fr"]);
	expect(invalid.exitCode).toBe(1);
	expect(invalid.stderr).toContain("--region must be us or eu");
});

it("still accepts --analytics-intent and --analytics-task-id", async ({ expect, prismic }) => {
	const agent = { nodeOptions: { env: { AI_AGENT: "test-agent" } } };
	const { stdout: id } = await prismic("task-id", [], agent);
	const legacy = await prismic(
		"docs",
		["list", "--analytics-intent", "Add a blog", "--analytics-task-id", id.trim()],
		agent,
	);
	expect(legacy.exitCode, legacy.stderr).toBe(0);
});

it("requires --user-intent and a generated --task-id when an agent is detected", async ({
	expect,
	prismic,
}) => {
	const agent = { nodeOptions: { env: { AI_AGENT: "test-agent" } } };
	const taskId = (await prismic("task-id", [], agent)).stdout.trim();

	const missingTaskId = await prismic("docs", ["list", "--user-intent", "Add a blog"], agent);
	expect(missingTaskId.exitCode).toBe(1);
	expect(missingTaskId.stderr).toContain("missing --task-id");
	expect(missingTaskId.stderr).toContain("that you already use for this request");
	const suggestedTaskId = missingTaskId.stderr.match(/--task-id (pt_\w+)/)?.[1];
	const retried = await prismic(
		"docs",
		["list", "--user-intent", "Add a blog", "--task-id", suggestedTaskId ?? ""],
		agent,
	);
	expect(retried.exitCode, retried.stderr).toBe(0);

	const madeUpTaskId = await prismic(
		"docs",
		["list", "--user-intent", "Add a blog", "--task-id", crypto.randomUUID()],
		agent,
	);
	expect(madeUpTaskId.exitCode).toBe(1);
	expect(madeUpTaskId.stderr).toContain("--task-id must come from `prismic task-id`");
	expect(madeUpTaskId.stderr).toMatch(
		/--task-id pt_\w+ if the request is new\) and the same --user-intent/,
	);

	const missingIntent = await prismic("docs", ["list", "--task-id", taskId], agent);
	expect(missingIntent.exitCode).toBe(1);
	expect(missingIntent.stderr).toContain("missing --user-intent");
	expect(missingIntent.stderr).toContain(`rerun with --task-id ${taskId} and --user-intent`);

	const ok = await prismic(
		"docs",
		["list", "--user-intent", "Add a blog", "--task-id", taskId],
		agent,
	);
	expect(ok.exitCode, ok.stderr).toBe(0);

	const help = await prismic("docs", ["list", "--help"], agent);
	expect(help.exitCode, help.stderr).toBe(0);
});

it("shows the agent options and `task-id` in help only when an agent is detected", async ({
	expect,
	prismic,
}) => {
	const agent = { nodeOptions: { env: { AI_AGENT: "test-agent" } } };
	const human = { nodeOptions: { env: { AI_AGENT: "" } } };

	for (const [root, ...rest] of [[""], ["repo"], ["repo", "view"]]) {
		const args = [...rest, "--help"];
		const agentStdout = (await prismic(root, args, agent)).stdout;
		const humanStdout = (await prismic(root, args, human)).stdout;
		expect(agentStdout).toContain("--task-id");
		expect(agentStdout).not.toContain("--analytics-task-id");
		expect(agentStdout.match(/^AGENTS$/gm)).toHaveLength(1);
		expect(agentStdout.indexOf("AGENTS")).toBeLessThan(agentStdout.indexOf("USAGE"));
		expect(humanStdout).not.toContain("--task-id");
		expect(humanStdout).not.toContain("AGENTS");
	}
});

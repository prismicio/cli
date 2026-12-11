import { readFile, writeFile } from "node:fs/promises";

import { it } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, exitCode } = await prismic("env", ["set", "--help"]);
	expect(exitCode).toBe(0);
	expect(stdout).toContain("prismic env set <environment> [options]");
});

// TODO: Test setting a non-production environment once the e2e setup can create
// one. It should write the environment's domain to .env.local as the active
// repository. The test repository only has production, so it can't be covered yet.

it("asks to remove the environment variable when setting to production", async ({
	expect,
	prismic,
	project,
	repo,
}) => {
	const path = new URL(".env.local", project);
	await writeFile(path, "NEXT_PUBLIC_PRISMIC_ENVIRONMENT=my-repo-staging");

	const { stdout, exitCode } = await prismic("env", ["set", repo]);
	expect(exitCode).toBe(0);
	expect(stdout).toContain("## Select the environment");
	expect(stdout).toContain(
		`Remove the \`PRISMIC_ENVIRONMENT\` environment variable so the website uses the production environment "${repo}".`,
	);
	expect(await readFile(path, "utf8")).toBe("NEXT_PUBLIC_PRISMIC_ENVIRONMENT=my-repo-staging");
});

it("rejects an unknown environment", async ({ expect, prismic }) => {
	const { exitCode } = await prismic("env", ["set", "does-not-exist"]);
	expect(exitCode).toBe(1);
});

import { readFile, writeFile } from "node:fs/promises";

import { it } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, exitCode } = await prismic("env", ["unset", "--help"]);
	expect(exitCode).toBe(0);
	expect(stdout).toContain("prismic env unset [options]");
});

it("asks to remove the environment variable", async ({ expect, prismic, repo, project }) => {
	const path = new URL(".env.local", project);
	await writeFile(path, "NEXT_PUBLIC_PRISMIC_ENVIRONMENT=my-repo-staging");

	const { stdout, exitCode } = await prismic("env", ["unset"]);
	expect(exitCode).toBe(0);
	expect(stdout).toContain(
		`Remove the \`PRISMIC_ENVIRONMENT\` environment variable (with any framework prefix) from the website's environment files so it uses the production environment "${repo}".`,
	);
	expect(await readFile(path, "utf8")).toBe("NEXT_PUBLIC_PRISMIC_ENVIRONMENT=my-repo-staging");
});

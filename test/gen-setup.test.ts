import { readdir, readFile, rm, writeFile } from "node:fs/promises";

import { it, useSvelteKit } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic gen setup [options]");
});

it("prints the integration spec without writing files", async ({ expect, project, prismic }) => {
	const before = await readdir(project, { recursive: true });
	const packageJson = await readFile(new URL("package.json", project), "utf8");

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("# Code changes for you to make");
	expect(stdout).toContain("## Integrate Prismic into the website");
	expect(stdout).toContain("### 1. Choose the architecture");
	expect(stdout).toContain("Never ship these");
	expect(stdout).toContain("npx prismic check http://localhost:<port>");
	expect(stdout).toContain("NOT DONE: freshness unproven");

	expect(await readdir(project, { recursive: true })).toEqual(before);
	expect(await readFile(new URL("package.json", project), "utf8")).toBe(packageJson);
});

it("prints requirements without code by default", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["setup"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("they are requirements, not code");
	expect(stdout).not.toContain("```ts");
});

it("prints inline Next.js code with PRISMIC_REFERENCE_MODE=nextjs", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["setup"], {
		nodeOptions: { env: { PRISMIC_REFERENCE_MODE: "nextjs" } },
	});
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("the reference code is Next.js");
	expect(stdout).toContain("```ts filename=prismicio.ts");
});

it("points a Next.js project to the Next.js guide", async ({ expect, prismic }) => {
	const { stdout } = await prismic("gen", ["setup"]);
	expect(stdout).toContain("This is a Next.js project");
	expect(stdout).toContain("prismic docs view nextjs");
});

it("points a SvelteKit project to the SvelteKit guide", async ({ expect, project, prismic }) => {
	await useSvelteKit(project);
	const { stdout } = await prismic("gen", ["setup"]);
	expect(stdout).toContain("prismic docs view sveltekit");
	expect(stdout).not.toContain("This is a Next.js project");
});

it("points a project in another language to the integrate guide", async ({
	expect,
	project,
	prismic,
}) => {
	await rm(new URL("package.json", project));
	await rm(new URL("node_modules/", project), { recursive: true });
	await writeFile(new URL("manage.py", project), "");

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(
		"For details of each requirement, with protocols that work in any language, read `prismic docs view integrate`.",
	);
	expect(stdout).not.toContain("prismic docs view nextjs");
});

it("prints the types step in a TypeScript project", async ({ expect, project, prismic }) => {
	await writeFile(new URL("tsconfig.json", project), "{}");
	const { stdout } = await prismic("gen", ["setup"]);
	expect(stdout).toContain("npx prismic gen types > prismicio-types.d.ts");
});

it("shortens sections already printed for the same task", async ({ expect, project, prismic }) => {
	await writeFile(new URL("tsconfig.json", project), "{}");
	const { stdout: taskId } = await prismic("task-id");

	const first = await prismic("gen", ["setup", "--task-id", taskId.trim()]);
	expect(first.stdout).toContain("they are requirements, not code");
	expect(first.stdout).not.toContain("Unchanged:");

	const second = await prismic("gen", ["setup", "--task-id", taskId.trim()]);
	expect(second.stdout).toContain("## Integrate Prismic into the website");
	expect(second.stdout).toContain("Model-only changes, as explained earlier in this task.");
	expect(second.stdout).toContain("Unchanged:");
	expect(second.stdout).toContain("run it again: `npx prismic gen types > prismicio-types.d.ts`");

	const other = await prismic("gen", [
		"setup",
		"--task-id",
		(await prismic("task-id")).stdout.trim(),
	]);
	expect(other.stdout).not.toContain("Unchanged:");
});

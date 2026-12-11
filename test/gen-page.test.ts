import { readdir, writeFile } from "node:fs/promises";

import { buildCustomType, it, writeLocalCustomType } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["page", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic gen page <type-id> [options]");
});

it("prints the requirements of a page without writing files", async ({
	expect,
	project,
	prismic,
}) => {
	const customType = buildCustomType({ format: "page", repeatable: false });
	await writeLocalCustomType(project, customType);
	const before = await readdir(project, { recursive: true });

	const { stdout, stderr, exitCode } = await prismic("gen", ["page", customType.id]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`## Write the page for the "${customType.label}" page type`);
	expect(stdout).toContain(`getSingle("${customType.id}")`);
	expect(stdout).toContain(`[[at(document.type, "${customType.id}")]]`);
	expect(await readdir(project, { recursive: true })).toEqual(before);
});

it("fetches a repeatable page by its UID", async ({ expect, project, prismic }) => {
	const customType = buildCustomType({ format: "page", repeatable: true });
	await writeLocalCustomType(project, customType);

	const { stdout } = await prismic("gen", ["page", customType.id]);
	expect(stdout).toContain(`getByUID("${customType.id}", uid)`);
	expect(stdout).toContain(`[[at(my.${customType.id}.uid, "<uid>")]]`);
	expect(stdout).toContain("Generate or route one page for each document.");
});

it("prints inline Next.js code with PRISMIC_REFERENCE_MODE=nextjs", async ({
	expect,
	project,
	prismic,
}) => {
	const customType = buildCustomType({ format: "page", repeatable: false });
	await writeLocalCustomType(project, customType);

	const { stdout } = await prismic("gen", ["page", customType.id], {
		nodeOptions: { env: { PRISMIC_REFERENCE_MODE: "nextjs" } },
	});
	expect(stdout).toContain("```tsx filename=app/");
	expect(stdout).toContain(`getSingle("${customType.id}"`);
});

it("errors for a non-page type", async ({ expect, project, prismic }) => {
	const customType = buildCustomType({ format: "custom" });
	await writeLocalCustomType(project, customType);

	const { stderr, exitCode } = await prismic("gen", ["page", customType.id]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain(`"${customType.id}" is not a page type.`);
});

it("errors for an unknown type", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("gen", ["page", "unknown"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain('Type "unknown" does not exist.');
});

it("uses the route from prismic.config.json", async ({ expect, project, prismic, repo }) => {
	const customType = buildCustomType({ format: "page", repeatable: true });
	await writeLocalCustomType(project, customType);
	await writeFile(
		new URL("prismic.config.json", project),
		JSON.stringify({
			repositoryName: repo,
			routes: [{ type: customType.id, path: "/articles/:uid" }],
		}),
	);

	const { stdout, stderr, exitCode } = await prismic("gen", ["page", customType.id]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Serve the type's documents at its route, `/articles/:uid`");
});

it("skips routes for a single document", async ({ expect, project, prismic, repo }) => {
	const customType = buildCustomType({ format: "page", repeatable: true });
	await writeLocalCustomType(project, customType);
	await writeFile(
		new URL("prismic.config.json", project),
		JSON.stringify({
			repositoryName: repo,
			routes: [
				{ type: customType.id, uid: "home", path: "/" },
				{ type: customType.id, path: "/articles/:uid" },
			],
		}),
	);

	const { stdout } = await prismic("gen", ["page", customType.id]);
	expect(stdout).toContain("Serve the type's documents at its route, `/articles/:uid`");
});

it("uses the default path for a route with an optional param", async ({
	expect,
	project,
	prismic,
	repo,
}) => {
	const customType = buildCustomType({ format: "page", repeatable: true });
	await writeLocalCustomType(project, customType);
	await writeFile(
		new URL("prismic.config.json", project),
		JSON.stringify({
			repositoryName: repo,
			routes: [{ type: customType.id, path: "/:lang?/articles/:uid" }],
		}),
	);

	const { stdout, stderr, exitCode } = await prismic("gen", ["page", customType.id]);
	expect(exitCode, stderr).toBe(0);
	const path = `/${customType.id.toLowerCase()}/:uid`;
	expect(stdout).toContain(
		`The route /:lang?/articles/:uid has optional or repeated params, so the reference uses the default path ${path}.`,
	);
	expect(stdout).toContain(`Serve the type's documents at its route, \`${path}\``);
});

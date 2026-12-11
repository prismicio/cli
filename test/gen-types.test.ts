import { mkdir, writeFile } from "node:fs/promises";
import { sep } from "node:path";

import { buildCustomType, buildSlice, it, writeLocalCustomType, writeLocalSlice } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["types", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic gen types [options]");
});

it("prints types for local models", async ({ expect, project, prismic }) => {
	const customType = buildCustomType();
	await writeLocalCustomType(project, customType);
	const slice = buildSlice();
	await writeLocalSlice(project, slice);

	const { stderr, exitCode, stdout } = await prismic("gen", ["types"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain('import type * as prismic from "@prismicio/client";');
	expect(stdout).toContain(customType.id);
	expect(stdout).toContain(slice.id);
	await expect(project).not.toHaveFile("prismicio-types.d.ts");
});

it("prints types with no models", async ({ expect, prismic }) => {
	const { stderr, exitCode, stdout } = await prismic("gen", ["types"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain('import type * as prismic from "@prismicio/client";');
});

it("names a model file that is not valid JSON", async ({ expect, project, prismic }) => {
	await mkdir(new URL(".prismic/slices/", project), { recursive: true });
	await writeFile(new URL(".prismic/slices/invalid.json", project), "{");

	const { stderr, exitCode } = await prismic("gen", ["types"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain(
		`${[".prismic", "slices", "invalid.json"].join(sep)}: Expected property name or '}' in JSON`,
	);
	expect(stderr).not.toContain("reached a bug");
});

it("names a model file that isn't a valid model", async ({ expect, project, prismic }) => {
	await mkdir(new URL(".prismic/slices/", project), { recursive: true });
	await writeFile(new URL(".prismic/slices/invalid.json", project), "{}");

	const { stderr, exitCode } = await prismic("gen", ["types"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain(
		`${[".prismic", "slices", "invalid.json"].join(sep)}: This file is not a valid model.`,
	);
	expect(stderr).not.toContain("reached a bug");
});

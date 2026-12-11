import { readdir } from "node:fs/promises";

import { buildSlice, it, writeLocalSlice } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["slice-index", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic gen slice-index [options]");
});

it("prints the keys of the slice components map", async ({ expect, project, prismic }) => {
	const sliceA = buildSlice();
	const sliceB = buildSlice();
	await writeLocalSlice(project, sliceA);
	await writeLocalSlice(project, sliceB);
	const before = await readdir(project, { recursive: true });

	const { stderr, exitCode, stdout } = await prismic("gen", ["slice-index"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("## Slice components map");
	expect(stdout).toContain(`- \`${sliceA.id}\` ("${sliceA.name}")`);
	expect(stdout).toContain(`- \`${sliceB.id}\` ("${sliceB.name}")`);
	expect(await readdir(project, { recursive: true })).toEqual(before);
});

it("says when there are no slices", async ({ expect, prismic }) => {
	const { stdout } = await prismic("gen", ["slice-index"]);
	expect(stdout).toContain("- (no slices)");
});

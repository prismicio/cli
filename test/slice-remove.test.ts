import {
	buildCustomType,
	buildSlice,
	it,
	readLocalCustomType,
	readLocalSlice,
	writeLocalCustomType,
	writeLocalSlice,
} from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("slice", ["remove", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic slice remove <id> [options]");
});

it("removes a slice", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	await writeLocalSlice(project, slice);

	const { stdout, stderr, exitCode } = await prismic("slice", ["remove", slice.id]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`Slice removed: ${slice.id}`);

	const removed = await readLocalSlice(project, slice.id);
	expect(removed).toBeUndefined();
});

it("disconnects the slice from every type", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	const otherSlice = buildSlice();
	const buildPageType = (sliceZone: string) =>
		buildCustomType({
			format: "page",
			json: {
				Main: {
					[sliceZone]: {
						type: "Slices",
						config: {
							choices: {
								[slice.id]: { type: "SharedSlice" },
								[otherSlice.id]: { type: "SharedSlice" },
							},
						},
					},
				},
			},
		});
	const customTypes = [buildPageType("slices"), buildPageType("body")];

	await writeLocalSlice(project, slice);
	await writeLocalSlice(project, otherSlice);
	for (const customType of customTypes) await writeLocalCustomType(project, customType);

	const { stdout, stderr, exitCode } = await prismic("slice", ["remove", slice.id]);
	expect(exitCode, stderr).toBe(0);

	for (const { id } of customTypes) {
		expect(stdout).toContain(`Disconnected slice "${slice.id}" from "${id}"`);
		const updated = JSON.stringify(await readLocalCustomType(project, id));
		expect(updated).not.toContain(slice.id);
		expect(updated).toContain(otherSlice.id);
	}
});

it("keeps a legacy slice with the same ID", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	const customType = buildCustomType({
		json: {
			Main: { body: { type: "Slices", config: { choices: { [slice.id]: { type: "Slice" } } } } },
		},
	});

	await writeLocalSlice(project, slice);
	await writeLocalCustomType(project, customType);

	const { stderr, exitCode } = await prismic("slice", ["remove", slice.id]);
	expect(exitCode, stderr).toBe(0);

	expect(await readLocalCustomType(project, customType.id)).toEqual(customType);
});

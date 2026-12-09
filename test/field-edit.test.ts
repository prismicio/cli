import { writeFile } from "node:fs/promises";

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
	const { stdout, stderr, exitCode } = await prismic("field", ["edit", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic field edit <id> [options]");
});

it("edits a field label on a slice", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.my_field = { type: "Boolean", config: { label: "Old Label" } };
	await writeLocalSlice(project, slice);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"my_field",
		"--from-slice",
		slice.id,
		"--label",
		"New Label",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: my_field");

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.my_field;
	expect(field).toMatchObject({ type: "Boolean", config: { label: "New Label" } });
});

it("edits a field label on a custom type", async ({ expect, prismic, project }) => {
	const customType = buildCustomType({
		json: {
			Main: {
				title: {
					type: "StructuredText",
					config: { label: "Title", single: "heading1" },
				},
			},
		},
	});
	await writeLocalCustomType(project, customType);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"title",
		"--from-type",
		customType.id,
		"--label",
		"Page Title",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: title");

	const updated = await readLocalCustomType(project, customType.id);
	expect(updated.json.Main.title).toMatchObject({
		type: "StructuredText",
		config: { label: "Page Title" },
	});
});

it("keeps a custom type's route", async ({ expect, prismic, project, repo }) => {
	const customType = buildCustomType({
		format: "custom",
		json: { Main: { title: { type: "Text", config: { label: "Title" } } } },
	});
	await writeLocalCustomType(project, customType);
	const route = { type: customType.id, path: "/:uid" };
	await writeFile(
		new URL("prismic.config.json", project),
		JSON.stringify({ repositoryName: repo, routes: [route] }),
	);

	const { stderr, exitCode } = await prismic("field", [
		"edit",
		"title",
		"--from-type",
		customType.id,
		"--label",
		"Heading",
	]);
	expect(exitCode, stderr).toBe(0);

	await expect(project).toHaveRoute(route);
});

it("edits rich text labels", async ({ expect, prismic, project }) => {
	const customType = buildCustomType({
		json: {
			Main: {
				body: {
					type: "StructuredText",
					config: { label: "Body", multi: "paragraph" },
				},
			},
		},
	});
	await writeLocalCustomType(project, customType);

	const { exitCode } = await prismic("field", [
		"edit",
		"body",
		"--from-type",
		customType.id,
		"--labels",
		"highlight,inline-code",
	]);
	expect(exitCode).toBe(0);

	const updated = await readLocalCustomType(project, customType.id);
	expect(updated.json.Main.body).toMatchObject({
		type: "StructuredText",
		config: { multi: "paragraph", labels: ["highlight", "inline-code"] },
	});
});

it("edits boolean field options", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.is_active = { type: "Boolean", config: { label: "Active" } };
	await writeLocalSlice(project, slice);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"is_active",
		"--from-slice",
		slice.id,
		"--default-true",
		"--true-label",
		"Yes",
		"--false-label",
		"No",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: is_active");

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.is_active;
	expect(field).toMatchObject({
		type: "Boolean",
		config: {
			default_value: true,
			placeholder_true: "Yes",
			placeholder_false: "No",
		},
	});
});

it("sets a boolean field's default value to false", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.is_active = {
		type: "Boolean",
		config: { label: "Active", default_value: true },
	};
	await writeLocalSlice(project, slice);

	const { stderr, exitCode } = await prismic("field", [
		"edit",
		"is_active",
		"--from-slice",
		slice.id,
		"--default-false",
	]);
	expect(exitCode, stderr).toBe(0);

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.is_active;
	expect(field).toMatchObject({ type: "Boolean", config: { default_value: false } });
});

it("errors when both --default-true and --default-false are given", async ({
	expect,
	prismic,
	project,
}) => {
	const slice = buildSlice();
	slice.variations[0].primary!.is_active = { type: "Boolean", config: { label: "Active" } };
	await writeLocalSlice(project, slice);

	const { stderr, exitCode } = await prismic("field", [
		"edit",
		"is_active",
		"--from-slice",
		slice.id,
		"--default-true",
		"--default-false",
	]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Only one of --default-true or --default-false can be specified.");
});

it("edits number field options", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.quantity = { type: "Number", config: { label: "Quantity" } };
	await writeLocalSlice(project, slice);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"quantity",
		"--from-slice",
		slice.id,
		"--min",
		"0",
		"--max",
		"100",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: quantity");

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.quantity;
	expect(field).toMatchObject({
		type: "Number",
		config: { min: 0, max: 100 },
	});
});

it("edits select field options", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.color = {
		type: "Select",
		config: { label: "Color", options: ["red", "blue"] },
	};
	await writeLocalSlice(project, slice);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"color",
		"--from-slice",
		slice.id,
		"--default-value",
		"green",
		"--option",
		"red",
		"--option",
		"green",
		"--option",
		"blue",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: color");

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.color;
	expect(field).toMatchObject({
		type: "Select",
		config: {
			default_value: "green",
			options: ["red", "green", "blue"],
		},
	});
});

it("edits content relationship field with --field", async ({ expect, prismic, project }) => {
	const target = buildCustomType({
		json: { Main: { title: { type: "Text", config: { label: "Title" } } } },
	});
	await writeLocalCustomType(project, target);

	const owner = buildCustomType();
	owner.json.Main.my_link = {
		type: "Link",
		config: { label: "My Link", select: "document", customtypes: [target.id] },
	};
	await writeLocalCustomType(project, owner);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"my_link",
		"--from-type",
		owner.id,
		"--field",
		"title",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: my_link");

	const updated = await readLocalCustomType(project, owner.id);
	expect(updated.json.Main.my_link).toMatchObject({
		type: "Link",
		config: {
			select: "document",
			customtypes: [{ id: target.id, fields: ["title"] }],
		},
	});
});

it("edits a link field's allowed link type", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.cta_link = {
		type: "Link",
		config: { label: "CTA Link", select: "document" },
	};
	await writeLocalSlice(project, slice);

	const { exitCode } = await prismic("field", [
		"edit",
		"cta_link",
		"--from-slice",
		slice.id,
		"--allow",
		"web",
	]);
	expect(exitCode).toBe(0);

	const updated = await readLocalSlice(project, slice.id);
	expect(updated!.variations[0].primary!.cta_link).toMatchObject({
		type: "Link",
		config: { select: "web" },
	});
});

it("clears a link field's custom type restriction", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.cta_link = {
		type: "Link",
		config: { label: "CTA Link", customtypes: ["page"] },
	};
	await writeLocalSlice(project, slice);

	const { exitCode } = await prismic("field", [
		"edit",
		"cta_link",
		"--from-slice",
		slice.id,
		"--custom-type=",
	]);
	expect(exitCode).toBe(0);

	const updated = await readLocalSlice(project, slice.id);
	expect(updated!.variations[0].primary!.cta_link.config).not.toHaveProperty("customtypes");
});

it("edits link field options", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.cta_link = {
		type: "Link",
		config: { label: "CTA Link", allowTargetBlank: false },
	};
	await writeLocalSlice(project, slice);

	const { stdout, stderr, exitCode } = await prismic("field", [
		"edit",
		"cta_link",
		"--from-slice",
		slice.id,
		"--allow-target-blank",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Field updated: cta_link");

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.cta_link;
	expect(field).toMatchObject({
		type: "Link",
		config: { allowTargetBlank: true },
	});
});

it("turns off link text and new tab", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].primary!.cta_link = {
		type: "Link",
		config: { label: "CTA Link", allowText: true, allowTargetBlank: true },
	};
	await writeLocalSlice(project, slice);

	const { stderr, exitCode } = await prismic("field", [
		"edit",
		"cta_link",
		"--from-slice",
		slice.id,
		"--no-allow-text",
		"--no-allow-target-blank",
	]);
	expect(exitCode, stderr).toBe(0);

	const updated = await readLocalSlice(project, slice.id);
	const field = updated!.variations[0].primary!.cta_link;
	expect(field.config).not.toHaveProperty("allowText");
	expect(field.config).not.toHaveProperty("allowTargetBlank");
});

it("edits a field in a slice's legacy items zone", async ({ expect, prismic, project }) => {
	const slice = buildSlice();
	slice.variations[0].items = { label: { type: "Text", config: { label: "Old Label" } } };
	await writeLocalSlice(project, slice);

	const { stderr, exitCode } = await prismic("field", [
		"edit",
		"label",
		"--from-slice",
		slice.id,
		"--legacy-items-zone",
		"--label",
		"New Label",
	]);
	expect(exitCode, stderr).toBe(0);

	const updated = await readLocalSlice(project, slice.id);
	expect(updated!.variations[0].items!.label).toMatchObject({ config: { label: "New Label" } });
});

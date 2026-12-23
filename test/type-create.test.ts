import { access, mkdir, rm, writeFile } from "node:fs/promises";
import { sep } from "node:path";

import { snakeCase } from "change-case";

import { buildCustomType, it, readLocalCustomType, writeLocalCustomType } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("type", ["create", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic type create <name> [options]");
});

it("creates a custom type", async ({ expect, prismic, project }) => {
	const { label } = buildCustomType({ format: "custom" });

	const { stdout, stderr, exitCode } = await prismic("type", ["create", label!]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`Created type "${label}"`);

	const id = snakeCase(label!);
	expect(stdout).toContain(`prismic field add <type> <field_id> --to-type ${id}`);
	const created = await readLocalCustomType(project, id);
	expect(created).toMatchObject({ label, format: "custom", repeatable: true });
	expect(created.json.Main.uid).toEqual({ type: "UID", config: { label: "UID" } });
});

it("creates a page type with --format page", async ({ expect, prismic, project }) => {
	const { label } = buildCustomType({ format: "page" });

	const { stdout, stderr, exitCode } = await prismic("type", [
		"create",
		label!,
		"--format",
		"page",
	]);
	expect(exitCode, stderr).toBe(0);
	const id = snakeCase(label!);
	expect(stdout).toContain(
		`Created type "${label}" (id: "${id}", format: "page") with a UID field and a slice zone`,
	);
	expect(stdout).toContain(`prismic slice connect <slice> --to ${id}`);

	const created = await readLocalCustomType(project, id);
	expect(created).toMatchObject({ format: "page", repeatable: true });
	expect(created.json).toHaveProperty("SEO & Metadata");
	expect(created.json.Main).toHaveProperty("slices");
	expect(created.json.Main.uid).toEqual({ type: "UID", config: { label: "UID" } });
});

it("creates a single custom type", async ({ expect, prismic, project }) => {
	const { label } = buildCustomType({ format: "custom" });

	const { stdout, stderr, exitCode } = await prismic("type", ["create", label!, "--single"]);
	expect(exitCode, stderr).toBe(0);

	const id = snakeCase(label!);
	expect(stdout).toContain(`Created type "${label}" (id: "${id}", format: "custom")\n`);
	const created = await readLocalCustomType(project, id);
	expect(created).toMatchObject({ format: "custom", repeatable: false });
	expect(created.json.Main).not.toHaveProperty("uid");
});

it("creates a custom type with a custom id", async ({ expect, prismic, project }) => {
	const { label } = buildCustomType({ format: "custom" });
	const id = `custom_type_${crypto.randomUUID().split("-")[0]}`;

	const { stdout, stderr, exitCode } = await prismic("type", ["create", label!, "--id", id]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`Created type "${label}" (id: "${id}"`);

	const created = await readLocalCustomType(project, id);
	expect(created.id).toBe(id);
});

it("keeps an existing page file", async ({ expect, prismic, project }) => {
	const { label } = buildCustomType({ format: "page" });
	const id = snakeCase(label!);
	const path = `app/${id.replaceAll("_", "-")}/[uid]/page.jsx`;
	await mkdir(new URL(".", new URL(path, project)), { recursive: true });
	await writeFile(new URL(path, project), "// existing page");

	const { stdout, stderr, exitCode } = await prismic("type", [
		"create",
		label!,
		"--format",
		"page",
	]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(
		`Skipped ${path.replaceAll("/", sep)} (already exists). Run \`prismic gen page ${id}\` to get the code.`,
	);

	await expect(project).toHaveFile(path, { contains: "// existing page" });
});

it("rejects invalid --format", async ({ expect, prismic }) => {
	const { label } = buildCustomType();

	const { stderr, exitCode } = await prismic("type", ["create", label!, "--format", "invalid"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain('Invalid format: "invalid"');
});

it("rejects an existing type id", async ({ expect, prismic, project }) => {
	const existing = buildCustomType();
	await writeLocalCustomType(project, existing);

	const { stderr, exitCode } = await prismic("type", ["create", "New", "--id", existing.id]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain(`Type "${existing.id}" already exists`);
	expect(stderr).toContain(`prismic type edit ${existing.id}`);

	const unchanged = await readLocalCustomType(project, existing.id);
	expect(unchanged).toEqual(existing);
});

it.for([
	{ existing: "app/(site)/page.js", type: ["Homepage", "--single"], added: "app/page.jsx" },
	{ existing: "app/[[...path]]/page.js", type: ["Homepage", "--single"], added: "app/page.jsx" },
	{ existing: "app/[slug]/page.js", type: ["Page"], added: "app/[uid]/page.jsx" },
	{ existing: "app/(site)/[...slug]/page.js", type: ["Page"], added: "app/[uid]/page.jsx" },
	{ existing: "pages/[[...path]].js", type: ["Homepage", "--single"], added: "pages/index.jsx" },
	{ existing: "pages/[slug]/index.js", type: ["Page"], added: "pages/[uid].jsx" },
	{ existing: "pages/index.js", type: ["Homepage", "--single"], added: "app/page.jsx" },
])(
	"does not add a page that $existing already serves",
	async ({ existing, type, added }, { expect, project, prismic }) => {
		await rm(new URL("app/", project), { recursive: true });
		await mkdir(new URL(`${added.split("/")[0]}/`, project));
		await mkdir(new URL("./", new URL(existing, project)), { recursive: true });
		await writeFile(new URL(existing, project), "");

		const { stdout, stderr, exitCode } = await prismic("type", [
			"create",
			...type,
			"--format",
			"page",
		]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain(`Skipped ${existing.replaceAll("/", sep)} (already exists).`);
		await expect(access(new URL(added, project))).rejects.toThrow();
	},
);

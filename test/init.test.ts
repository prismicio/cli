import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { describe } from "vitest";

import {
	approveLogin,
	buildCustomType,
	captureOutput,
	failInstall,
	it,
	readLocalCustomType,
	writeLocalCustomType,
} from "./it";
import {
	addPreview,
	createInstantStartRepository,
	createRepository,
	deleteCustomType,
	deleteDocumentsByCustomType,
	deleteRepository,
	deleteSlice,
	getCustomTypes,
	getOnboardingCompletedSteps,
	getPreviews,
	getRepository,
	getSlices,
	insertCustomType,
	setSimulatorUrl,
} from "./prismic";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("init", ["--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic init [options]");
	expect(stdout).toContain("prismic docs view cli#set-up-a-type-builder-project");
	expect(stdout).toContain("--host");
});

it("shows the AGENTS section in help only when an agent is detected", async ({
	expect,
	prismic,
}) => {
	const agentHelp = (
		await prismic("init", ["--help"], { nodeOptions: { env: { AI_AGENT: "test-agent" } } })
	).stdout;
	const humanHelp = (await prismic("init", ["--help"])).stdout;
	expect(agentHelp.match(/^AGENTS$/gm)).toHaveLength(1);
	expect(agentHelp).toContain("used for analytics\n  only.\n\n  Do not ask the user");
	expect(agentHelp.indexOf("Do not ask the user")).toBeLessThan(agentHelp.indexOf("USAGE"));
	expect(humanHelp).not.toContain("AGENTS");
	expect(humanHelp).not.toContain("Do not ask the user");
});

it("fails if prismic.config.json already exists without --repo", async ({
	expect,
	prismic,
	repo,
}) => {
	const { exitCode, stderr } = await prismic("init");
	expect(exitCode).toBe(1);
	expect(stderr).toContain(`This project is already set up for Prismic (repository: ${repo}).`);
	expect(stderr).toContain("Run `prismic gen setup`");
	expect(stderr).toContain("Run `prismic init --repo <domain>`");
});

it("creates a repo if --repo is not provided and no legacy config exists", async ({
	expect,
	project,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	await rm(new URL("prismic.config.json", project));
	const { stderr, exitCode, stdout } = await prismic("init");
	const createdRepositoryMatch = stdout.match(/^Created repository: ([a-z0-9-]+)$/m);
	const name = createdRepositoryMatch?.[1];
	if (!name) throw new Error(`Could not find created repository name in output:\n${stdout}`);
	onTestFinished(() => deleteRepository(name, { token, password, host }));

	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Created repository:");
	expect(stdout).toContain("Initialized Prismic for repository");
	expect(stdout).toContain(`open https://${name}.${host}/builder`);
	expect(stdout).toContain("Did not download the starter project's code");
	expect(stdout).toContain("ask the user how to continue");

	const configRaw = await readFile(new URL("prismic.config.json", project), "utf-8");
	const config = JSON.parse(configRaw);
	expect(config.repositoryName).toBe(name);

	// The repository is seeded, so the starter's models are pulled.
	await expect(readLocalCustomType(project, "page")).resolves.toMatchObject({ id: "page" });

	const repository = await getRepository({ repo: name, token, host });
	expect(repository.simulatorUrl).toBe("http://localhost:3000/slice-simulator");

	const previews = await getPreviews({ repo: name, token, host });
	expect(previews.map((p) => p.url)).toEqual(["http://localhost:3000/api/preview"]);
}, 60_000);

it("creates an empty repo with --empty", async ({
	expect,
	project,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	await rm(new URL("prismic.config.json", project));
	const { stderr, exitCode, stdout } = await prismic("init", ["--empty", "--no-setup"]);
	const name = stdout.match(/^Created repository: ([a-z0-9-]+)$/m)?.[1];
	if (!name) throw new Error(`Could not find created repository name in output:\n${stdout}`);
	onTestFinished(() => deleteRepository(name, { token, password, host }));

	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Run `prismic type create <name>` to create a content type.");
	await expect(getCustomTypes({ repo: name, token, host })).resolves.toEqual([]);

	const previews = await getPreviews({ repo: name, token, host });
	expect(previews.map((p) => p.url)).toEqual(["http://localhost:3000/api/preview"]);
}, 60_000);

it("downloads the starter project in an empty folder", async ({
	expect,
	home,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const folder = new URL("empty/", home);
	await mkdir(folder);
	const { stderr, exitCode, stdout } = await prismic("init", ["--no-setup"], {
		nodeOptions: { cwd: fileURLToPath(folder) },
	});
	const name = stdout.match(/^Created repository: ([a-z0-9-]+)$/m)?.[1];
	if (name) onTestFinished(() => deleteRepository(name, { token, password, host }));
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Downloaded the starter project's code into this folder.");
	expect(stdout).toContain(
		`run \`npm install && npm run dev\`, then open https://${name}.${host}/builder`,
	);

	const packageJson = JSON.parse(await readFile(new URL("package.json", folder), "utf-8"));
	expect(packageJson.dependencies).toHaveProperty("next");

	const config = JSON.parse(await readFile(new URL("prismic.config.json", folder), "utf-8"));
	expect(config.repositoryName).toBe(name);
	await expect(readLocalCustomType(folder, "page")).resolves.toMatchObject({ id: "page" });
}, 120_000);

it("fails in an empty folder with --empty before creating a repository", async ({
	expect,
	home,
	prismic,
}) => {
	const folder = new URL("empty/", home);
	await mkdir(folder);
	const { stdout, stderr, exitCode } = await prismic("init", ["--empty", "--no-setup"], {
		nodeOptions: { cwd: fileURLToPath(folder) },
	});
	expect(exitCode).toBe(1);
	expect(stderr).toContain("An empty repository has no starter project to download.");
	expect(stdout).not.toContain("Created repository:");
});

it("fails in an empty folder when the repository has no starter", async ({
	expect,
	home,
	prismic,
	repo,
}) => {
	const folder = new URL("empty/", home);
	await mkdir(folder);
	const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"], {
		nodeOptions: { cwd: fileURLToPath(folder) },
	});
	expect(exitCode).toBe(1);
	expect(stderr).toContain(`Repository "${repo}" has no starter to download`);
});

it("does not download an Instant Start starter in an empty folder", async ({
	expect,
	home,
	prismic,
	token,
	host,
	password,
}) => {
	const repo = await createInstantStartRepository({ token, host });
	try {
		const folder = new URL("empty/", home);
		await mkdir(folder);
		const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"], {
			nodeOptions: { cwd: fileURLToPath(folder) },
		});
		expect(exitCode).toBe(1);
		expect(stderr).toContain("No supported framework found");
		await expect(access(new URL("package.json", folder))).rejects.toThrow();
	} finally {
		await deleteRepository(repo, { token, password, host });
	}
}, 120_000);

it("creates a repo with a display name from --repo-name", async ({
	expect,
	project,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	await rm(new URL("prismic.config.json", project));
	const repoName = `Test ${crypto.randomUUID().slice(0, 8)}`;
	const { stderr, exitCode, stdout } = await prismic("init", ["--repo-name", repoName]);
	const domain = stdout.match(/^Created repository: ([a-z0-9-]+)$/m)?.[1];
	if (!domain) throw new Error(`Could not find created repository name in output:\n${stdout}`);
	onTestFinished(() => deleteRepository(domain, { token, password, host }));

	expect(exitCode, stderr).toBe(0);
	const repository = await getRepository({ repo: domain, token, host });
	expect(repository.name).toBe(repoName);
}, 60_000);

it("fails if --repo and --repo-name are both provided", async ({ expect, prismic, repo }) => {
	const { exitCode, stderr } = await prismic("init", ["--repo", repo, "--repo-name", "Name"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("Only one of --repo or --repo-name can be specified.");
});

it("preserves existing preview config", async ({
	expect,
	project,
	prismic,
	token,
	password,
	host,
	onTestFinished,
}) => {
	const rawName = `CLI-Test-${crypto.randomUUID().slice(0, 8)}`;
	const name = rawName.toLowerCase();
	onTestFinished(() => deleteRepository(name, { token, password, host }));
	await createRepository(name, { token, host });

	const presetSimulator = "https://staging.example.com/slice-simulator";
	await setSimulatorUrl(presetSimulator, { repo: name, token, host });
	await addPreview("https://staging.example.com/api/preview", "Staging", {
		repo: name,
		token,
		host,
	});

	await rm(new URL("prismic.config.json", project));
	const { stderr, exitCode } = await prismic("init", ["--repo", rawName]);
	expect(exitCode, stderr).toBe(0);

	const repository = await getRepository({ repo: name, token, host });
	expect(repository.simulatorUrl).toBe(presetSimulator);

	const previews = await getPreviews({ repo: name, token, host });
	expect(previews.map((p) => p.label)).toEqual(["Staging"]);
}, 60_000);

it("initializes a project with --repo when logged in", async ({
	expect,
	project,
	prismic,
	repo,
	token,
	host,
}) => {
	await rm(new URL("prismic.config.json", project));

	const { stderr, exitCode, stdout } = await prismic("init", ["--repo", repo]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`Initialized Prismic for repository "${repo}"`);

	const configRaw = await readFile(new URL("prismic.config.json", project), "utf-8");
	const config = JSON.parse(configRaw);
	expect(config.repositoryName).toBe(repo);
	expect(config.host).toBe(host === "prismic.io" ? undefined : host);

	const completedSteps = await getOnboardingCompletedSteps({ repo, token, host });
	expect(completedSteps).toContain("connectPrismic");
}, 60_000);

it("reconnects an existing project with --repo", async ({ expect, project, prismic, repo }) => {
	await writeFile(
		new URL("prismic.config.json", project),
		JSON.stringify({
			repositoryName: "starter-placeholder",
			documentAPIEndpoint: "https://starter-placeholder.cdn.prismic.io/api/v2",
			libraries: ["./src/slices"],
			routes: [{ type: "page", path: "/:uid" }],
		}),
	);

	const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
	expect(exitCode, stderr).toBe(0);

	const config = JSON.parse(await readFile(new URL("prismic.config.json", project), "utf-8"));
	expect(config).toMatchObject({
		repositoryName: repo,
		libraries: ["./src/slices"],
		routes: [{ type: "page", path: "/:uid" }],
	});
	expect(config).not.toHaveProperty("documentAPIEndpoint");
}, 60_000);

it("prints instructions for adding the preview component", async ({
	expect,
	project,
	prismic,
	repo,
}) => {
	await rm(new URL("prismic.config.json", project));

	const { stdout, stderr, exitCode } = await prismic("init", ["--repo", repo]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("add <PrismicPreview> to your root layout");
	expect(stdout).toContain('import { PrismicPreview } from "@prismicio/next";');
}, 60_000);

it("skips the preview component instructions when the project renders it", async ({
	expect,
	project,
	prismic,
	repo,
}) => {
	await rm(new URL("prismic.config.json", project));
	await writeFile(new URL("app/layout.jsx", project), '<PrismicPreview repositoryName="a" />');

	const { stdout, stderr, exitCode } = await prismic("init", ["--repo", repo]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`Initialized Prismic for repository "${repo}"`);
	expect(stdout).not.toContain("PrismicPreview");
}, 60_000);

it("skips framework scaffolding with --no-setup", async ({ expect, project, prismic, repo }) => {
	await rm(new URL("prismic.config.json", project));

	const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
	expect(exitCode, stderr).toBe(0);

	// The config file is still written.
	const configRaw = await readFile(new URL("prismic.config.json", project), "utf-8");
	expect(JSON.parse(configRaw).repositoryName).toBe(repo);

	// No @prismicio/* packages are added and no install is run.
	const packageJson = JSON.parse(await readFile(new URL("package.json", project), "utf-8"));
	expect(packageJson.dependencies).not.toHaveProperty("@prismicio/client");
	await expect(access(new URL("package-lock.json", project))).rejects.toThrow();
}, 60_000);

it("logs in when not logged in, even on CI", async ({
	expect,
	project,
	prismic,
	logout,
	auth0,
	repo,
}) => {
	await rm(new URL("prismic.config.json", project));
	await logout();

	const proc = prismic("init", ["--repo", repo, "--no-browser", "--no-setup"], {
		nodeOptions: { env: { CI: "true" } },
	});
	const output = captureOutput(proc);
	await approveLogin(expect, output, auth0);
	const { exitCode } = await proc;
	expect(exitCode, output()).toBe(0);
	expect(output()).toContain("Logged in to Prismic as");
	const configRaw = await readFile(new URL("prismic.config.json", project), "utf-8");
	expect(JSON.parse(configRaw).repositoryName).toBe(repo);
}, 60_000);

it("starts a guest account when not logged in", async ({
	expect,
	project,
	prismic,
	logout,
	token,
	host,
	password,
	onTestFinished,
}) => {
	await rm(new URL("prismic.config.json", project));
	await logout();

	const { stdout, stderr, exitCode } = await prismic("init", ["--no-setup"], {
		nodeOptions: { env: { CI: "" } },
	});
	const name = stdout.match(/^Created repository: ([a-z0-9-]+)$/m)?.[1];
	if (name) onTestFinished(() => deleteRepository(name, { token, password, host }));
	expect(exitCode, stderr).toBe(0);
	expect(stderr).toMatch(
		/Guest account, disabled in .+ \(.+Z\)\. Claim it to keep your work: http/,
	);
}, 60_000);

it("says the guest account was claimed while its token still works", async ({
	expect,
	project,
	prismic,
	login,
	auth0,
}) => {
	await rm(new URL("prismic.config.json", project));
	await login({
		guest: {
			claimUrl: "https://example.com/claim",
			disablesAt: Date.now() + 3 * 60 * 60 * 1000,
			deletesAt: Date.now() + 14 * 24 * 60 * 60 * 1000,
		},
	});
	auth0.respondOnce("/user/profile", { status: 200, body: { guest: { status: "claimed" } } });

	const { stderr, exitCode } = await prismic("init", ["--no-setup"], {
		nodeOptions: { env: { CI: "" } },
	});
	expect(exitCode).toBe(1);
	expect(stderr).toContain(
		"Your guest account has been claimed. Run `prismic login` to carry on with the account that claimed it.",
	);
	expect(stderr).not.toContain("Guest account");
	expect((await prismic("whoami")).stderr).toContain("Not logged in.");
});

it("renews a rejected token instead of logging in again", async ({
	expect,
	project,
	prismic,
	login,
	auth0,
	repo,
}) => {
	await rm(new URL("prismic.config.json", project));
	await login({ accessToken: "rejected-token" });

	const proc = prismic("init", ["--repo", repo, "--no-setup"]);
	const output = captureOutput(proc);
	expect((await proc).exitCode, output()).toBe(0);
	expect(output()).not.toContain("Open this URL");
	expect(auth0.requestsTo("/oauth/token")).toHaveLength(1);
}, 60_000);

it("fails if repo is not in the user's account", async ({ expect, project, prismic }) => {
	await rm(new URL("prismic.config.json", project));
	const { exitCode, stderr } = await prismic("init", ["--repo", "nonexistent-repo-xyz-12345"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("not found in your account");
});

it("migrates slicemachine.config.json", async ({ expect, project, prismic, repo }) => {
	await rm(new URL("prismic.config.json", project));
	await writeFile(
		new URL("slicemachine.config.json", project),
		JSON.stringify({
			repositoryName: repo,
			libraries: ["./src/slices"],
		}),
	);

	const proc = prismic("init");
	const output = captureOutput(proc);

	// Wait for migration to complete, then kill — no need to wait for sync/install
	await expect.poll(output, { timeout: 15_000 }).toContain("Migrated slicemachine.config.json");
	proc.kill();

	const configRaw = await readFile(new URL("prismic.config.json", project), "utf-8");
	const config = JSON.parse(configRaw);
	expect(config.repositoryName).toBe(repo);
	expect(config.libraries).toEqual(["./src/slices"]);

	// Verify legacy config was deleted
	await expect(access(new URL("slicemachine.config.json", project))).rejects.toThrow();
});

it("uninstalls Slice Machine packages when migrating", async ({
	expect,
	project,
	prismic,
	repo,
}) => {
	await rm(new URL("prismic.config.json", project));
	await writeFile(
		new URL("package.json", project),
		JSON.stringify({
			dependencies: { next: "latest" },
			devDependencies: {
				"slice-machine-ui": "^2.0.0",
				// A non-matching adapter, to verify any @slicemachine/adapter-* is removed.
				"@slicemachine/adapter-nuxt": "^0.3.0",
			},
		}),
	);
	await writeFile(
		new URL("slicemachine.config.json", project),
		JSON.stringify({ repositoryName: repo, libraries: ["./src/slices"] }),
	);

	const proc = prismic("init");
	const output = captureOutput(proc);
	await expect.poll(output, { timeout: 15_000 }).toContain("Migrated slicemachine.config.json");
	proc.kill();

	const packageJson = JSON.parse(await readFile(new URL("package.json", project), "utf-8"));
	const allDependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };
	expect(allDependencies).not.toHaveProperty("slice-machine-ui");
	expect(allDependencies).not.toHaveProperty("@slicemachine/adapter-nuxt");
	expect(allDependencies).toHaveProperty("next");
});

it("fails with next steps when no supported framework is found", async ({
	expect,
	project,
	prismic,
}) => {
	await rm(new URL("prismic.config.json", project));
	await writeFile(new URL("package.json", project), JSON.stringify({ name: "my-site" }));
	const { exitCode, stderr } = await prismic("init");
	expect(exitCode).toBe(1);
	expect(stderr).toContain("No supported framework found");
	expect(stderr).toContain("prismic repo create --framework");
});

it("turns on the Type Builder when it is not enabled", async ({
	expect,
	project,
	prismic,
	repo,
}) => {
	await rm(new URL("prismic.config.json", project));
	const { exitCode, stdout, stderr } = await prismic("init", ["--repo", repo, "--no-setup"], {
		nodeOptions: { env: { PRISMIC_TYPE_BUILDER_ENABLED: "false" } },
	});
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`Turned on the Type Builder for repository "${repo}".`);
});

it("installs dependencies", { timeout: 30_000 }, async ({ expect, project, prismic, repo }) => {
	await rm(new URL("prismic.config.json", project));

	const { stderr, exitCode } = await prismic("init", ["--repo", repo]);
	expect(exitCode, stderr).toBe(0);

	// Verify the stubbed npm was invoked (it creates package-lock.json)
	await expect(access(new URL("package-lock.json", project))).resolves.toBeUndefined();
});

it(
	"tells the user how to finish when the install fails",
	{ timeout: 30_000 },
	async ({ expect, project, prismic, repo }) => {
		await rm(new URL("prismic.config.json", project));
		await failInstall(project);

		const { stderr, exitCode } = await prismic("init", ["--repo", repo]);
		expect(exitCode, stderr).toBe(0);
		expect(stderr).toContain("Could not install dependencies. Run `npm install` to finish.");
		expect(stderr).toContain("you don't need to run `prismic init` again");
	},
);

it("warns and keeps local models when reconnecting with model differences", async ({
	expect,
	project,
	prismic,
	repo,
}) => {
	// A local-only model makes the local/remote diff contain a deletion, which
	// blocks the automatic sync during an existing-project reconnect.
	const localOnly = buildCustomType();
	await writeLocalCustomType(project, localOnly);

	const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
	expect(exitCode, stderr).toBe(0);
	expect(stderr).toContain("Choose the source of truth");

	const localModel = await readLocalCustomType(project, localOnly.id);
	expect(localModel).toEqual(localOnly);
}, 60_000);

describe("with an isolated repository", () => {
	it.scoped({ isolateRepo: true });

	it("warns and keeps local models when reconnecting with a modified model", async ({
		expect,
		project,
		prismic,
		repo,
		token,
		host,
	}) => {
		const model = buildCustomType();
		await insertCustomType(model, { repo, token, host });
		const modified = { ...model, label: `${model.label}Modified` };
		await writeLocalCustomType(project, modified);

		const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
		expect(exitCode, stderr).toBe(0);
		expect(stderr).toContain("Choose the source of truth");

		const localModel = await readLocalCustomType(project, model.id);
		expect(localModel).toEqual(modified);
	}, 60_000);
});

it("completes the handoff for a starter project", async ({
	expect,
	project,
	prismic,
	token,
	host,
	password,
}) => {
	const repo = await createInstantStartRepository({ token, host });
	try {
		await writeFile(
			new URL("package.json", project),
			JSON.stringify({ name: "next-instant-start", dependencies: { next: "latest" } }),
		);
		await mkdir(new URL("documents/", project), { recursive: true });
		await writeFile(new URL("documents/homepage.json", project), "{}");
		await mkdir(new URL(".deployment/foo/", project), { recursive: true });
		await writeFile(new URL(".deployment/foo/bar", project), "test");

		const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
		expect(exitCode, stderr).toBe(0);

		const config = JSON.parse(await readFile(new URL("prismic.config.json", project), "utf-8"));
		expect(config.repositoryName).toBe(repo);

		const packageJson = JSON.parse(await readFile(new URL("package.json", project), "utf-8"));
		expect(packageJson.name).toBe(repo);

		// Starter artifacts are removed.
		await expect(access(new URL("documents/", project))).rejects.toThrow();
		await expect(access(new URL(".deployment/", project))).rejects.toThrow();

		// The hosted preview is replaced by the local Development preview.
		const previews = await getPreviews({ repo, token, host });
		const previewLabels = previews.map((preview) => preview.label);
		expect(previewLabels).toContain("Development");
		expect(previewLabels).not.toContain("Starter Preview");

		const repository = await getRepository({ repo, token, host });
		expect(repository.simulatorUrl).toBe("http://localhost:3000/slice-simulator");

		const completedSteps = await getOnboardingCompletedSteps({ repo, token, host });
		expect(completedSteps).toContain("instantStart_continueBuildingLocally");
	} finally {
		await deleteRepository(repo, { token, password, host });
	}
}, 120_000);

it("keeps starter artifacts when the local package does not match the starter", async ({
	expect,
	project,
	prismic,
	token,
	host,
	password,
}) => {
	const repo = await createInstantStartRepository({ token, host });
	try {
		// The fixture package.json has no name, so it cannot match the starter.
		await mkdir(new URL("documents/", project), { recursive: true });
		await writeFile(new URL("documents/homepage.json", project), "{}");
		await mkdir(new URL(".deployment/foo/", project), { recursive: true });
		await writeFile(new URL(".deployment/foo/bar", project), "test");

		const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
		expect(exitCode, stderr).toBe(0);

		await expect(access(new URL("documents/", project))).resolves.toBeUndefined();
		await expect(access(new URL(".deployment/", project))).resolves.toBeUndefined();
	} finally {
		await deleteRepository(repo, { token, password, host });
	}
}, 120_000);

it("fails when the starter repository has no models", async ({
	expect,
	prismic,
	token,
	host,
	password,
}) => {
	const repo = await createInstantStartRepository({ token, host });
	try {
		const [customTypes, slices] = await Promise.all([
			getCustomTypes({ repo, token, host }),
			getSlices({ repo, token, host }),
		]);
		for (const customType of customTypes) {
			await deleteDocumentsByCustomType(customType.id, { repo, token, host });
			await deleteCustomType(customType.id, { repo, token, host });
		}
		await Promise.all(slices.map((slice) => deleteSlice(slice.id, { repo, token, host })));

		const { stderr, exitCode } = await prismic("init", ["--repo", repo, "--no-setup"]);
		expect(exitCode).toBe(1);
		expect(stderr).toContain("has no starter models");
	} finally {
		await deleteRepository(repo, { token, password, host });
	}
}, 120_000);

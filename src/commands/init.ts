import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { gunzipSync } from "node:zlib";

import { type Adapter, FRAMEWORKS, getAdapter, NoSupportedFrameworkError } from "../adapters";
import { getHost, getToken, reauthenticate } from "../auth";
import { DEFAULT_PRISMIC_HOST, env } from "../env";
import { CommandError, createCommand, exclusiveOptions, type CommandConfig } from "../lib/command";
import {
	getInstallCommand,
	getMajorDependencyUpdates,
	installDependencies,
	MissingPackageJson,
	readPackageJson,
	removeDependencies,
	updatePackageJsonName,
} from "../lib/packageJson";
import {
	addPreview,
	deletePreview,
	enableTypeBuilder,
	getPreviews,
	getRepository,
	getUserProfile,
	type Repository,
	setSimulatorUrl,
} from "../lib/prismic/client";
import { diffModels, getLegacySlices, getRemoteModels } from "../lib/prismic/models";
import { completeOnboardingSteps } from "../lib/prismic/onboarding";
import { ForbiddenRequestError, UnauthorizedRequestError } from "../lib/request";
import { sentryCaptureError } from "../lib/sentry";
import { dedent } from "../lib/string";
import {
	type Config,
	createConfig,
	deleteLegacySliceMachineConfig,
	findProjectRoot,
	InvalidLegacySliceMachineConfigError,
	MissingPrismicConfigError,
	readConfig,
	readLegacySliceMachineConfig,
	UnknownProjectRootError,
	updateConfig,
} from "../project";
import { createRepo } from "./repo-create";

const config = {
	name: "prismic init",
	description: `
		Initialize a new Prismic project by creating a repository and
		prismic.config.json file. Detects the project framework, installs
		dependencies, and pulls models from Prismic. Prismic generates a random
		domain for the new repository. The domain cannot be chosen or changed.

		New repositories are seeded from a starter project. In an empty folder,
		init downloads the starter project's code. Init points the repository's
		previews and slice simulator at the local development server. Use
		--empty to create a repository with no models, pages, or starter
		preview.

		Use --repo to connect to an existing repository instead. If a
		slicemachine.config.json exists, its repository and settings will be
		migrated. Otherwise, init creates a new repository, even if the project
		used another one before. If a prismic.config.json exists, init requires
		--repo.

		When not logged in, init creates the repository in a guest account, so
		you can try Prismic before signing up. The account is disabled after a couple
		of days and deleted two weeks later. To keep your work, claim it with
		the link init prints.

		Run \`prismic docs view cli#set-up-a-type-builder-project\` for details.
	`,
	agents: `
		Do not ask the user whether to create a new repository or connect an
		existing one. Use --repo only for a repository the user names, and run init.

		If init sets up a guest account, tell the user right away. Pass on the
		claim link and when the account gets disabled, so they don't lose their work.
		They can open the repository without signing up if you run
		\`prismic repo view --web\`. If they would rather use their own Prismic
		account, run \`prismic login\` before init.
	`,
	options: {
		repo: {
			type: "string",
			short: "r",
			description: "Domain of an existing repository to connect to",
		},
		"repo-name": {
			type: "string",
			description: "Display name for the new repository (its domain is generated)",
		},
		empty: { type: "boolean", description: "Create the repository without starter content" },
		lang: {
			type: "string",
			short: "l",
			description: "Master locale for a new repository",
			deprecated: "New repositories use the starter's locale, en-us.",
		},
		"no-browser": {
			type: "boolean",
			description: "Skip opening the browser automatically during login",
		},
		"no-setup": {
			type: "boolean",
			description: "Skip framework scaffolding (dependencies and framework files)",
		},
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	exclusiveOptions(values, ["repo", "repo-name"]);
	const { repo: explicitRepo, "no-browser": noBrowser, "no-setup": noSetup } = values;

	let existingConfig: Config | undefined;
	try {
		existingConfig = await readConfig();
	} catch (error) {
		if (!(error instanceof MissingPrismicConfigError)) throw error;
	}
	if (existingConfig && !explicitRepo) {
		throw new CommandError(`
			This project is already set up for Prismic (repository: ${existingConfig.repositoryName}).

			Do one of the following:
			  - Run \`prismic gen setup\` to add missing framework files and install dependencies.
			  - Run \`prismic init --repo <domain>\` to connect the project to a different repository.
		`);
	}
	const isExistingProjectHandoff = existingConfig !== undefined && explicitRepo !== undefined;

	// Load legacy slicemachine.config.json
	let legacySliceMachineConfig;
	if (!existingConfig) {
		try {
			legacySliceMachineConfig = await readLegacySliceMachineConfig();
		} catch (error) {
			if (error instanceof InvalidLegacySliceMachineConfigError) {
				console.warn("Could not read slicemachine.config.json, ignoring.");
			}
		}
	}

	let repo = (explicitRepo ?? legacySliceMachineConfig?.repositoryName)?.toLowerCase();

	const host = await getHost();
	try {
		await getUserProfile({ getToken, host });
	} catch (error) {
		if (error instanceof UnauthorizedRequestError || error instanceof ForbiddenRequestError) {
			if (env.PRISMIC_TOKEN) throw error;
			await reauthenticate({ browser: !noBrowser, guest: !repo });
		} else {
			throw error;
		}
	}

	const isEmptyFolder =
		!existingConfig &&
		!legacySliceMachineConfig &&
		(await readdir(process.cwd())).every((name) => name.startsWith("."));

	let adapter = isEmptyFolder ? undefined : await getProjectAdapter();

	if (!repo) {
		repo = await createRepo({ name: values["repo-name"], empty: values.empty, host });
		console.info(`Created repository: ${repo}`);
	}

	const connectedRepository = await getRepository({ repo, getToken, host }).catch((error) => {
		if (!(error instanceof ForbiddenRequestError)) throw error;
		throw new CommandError(
			`Repository "${repo}" not found in your account. Check the name or request access to the repository.`,
		);
	});

	const { results: previews } = await getPreviews({ repo, getToken, host });
	const starterPreviews = previews.filter((preview) => getStarterSha(preview.url));

	if (isEmptyFolder) {
		const sha = starterPreviews[0] && getStarterSha(starterPreviews[0].url);
		if (!sha) {
			throw new CommandError(
				`Repository "${repo}" has no starter to download: it is empty, or its starter was already set up. Run \`prismic init --repo ${repo}\` inside the project that holds its code.`,
			);
		}
		await downloadStarter(sha, repo);
		existingConfig = await readConfig();
	}
	adapter ??= await getProjectAdapter();

	// The editor shows code snippets for the repository's framework.
	const isTypeBuilderEnabled =
		env.PRISMIC_TYPE_BUILDER_ENABLED ?? connectedRepository.quotas?.sliceMachineEnabled;
	if (!isTypeBuilderEnabled || connectedRepository.framework !== adapter.id) {
		try {
			await enableTypeBuilder(adapter.id, { repo, getToken, host });
			if (!isTypeBuilderEnabled)
				console.info(`Turned on the Type Builder for repository "${repo}".`);
		} catch (error) {
			if (!(error instanceof ForbiddenRequestError)) throw error;
			if (!isTypeBuilderEnabled) {
				throw new CommandError(
					`Repository "${repo}" uses the Legacy Builder. Only a repository administrator can turn on the Type Builder. Ask an administrator to run \`prismic init\`.`,
				);
			}
			console.warn(
				`Could not set the repository's framework to ${adapter.id}. Ask a repository administrator to run \`prismic init\`.`,
			);
		}
	}

	// Create or reconnect prismic.config.json
	try {
		const documentAPIEndpoint =
			host !== DEFAULT_PRISMIC_HOST ? `https://${repo}.cdn.${host}/api/v2/` : undefined;
		if (existingConfig) {
			await updateConfig({ repositoryName: repo, documentAPIEndpoint });
		} else {
			await createConfig({
				repositoryName: repo,
				documentAPIEndpoint,
				libraries: legacySliceMachineConfig?.libraries,
				routes: [],
			});
		}
	} catch (error) {
		if (error instanceof UnknownProjectRootError) {
			throw new CommandError(
				"Could not find a package.json file. Run this command from a project directory.",
			);
		}
		throw new CommandError("Failed to create prismic.config.json.");
	}

	if (legacySliceMachineConfig) {
		try {
			await deleteLegacySliceMachineConfig();
		} catch {}
		// Slice Machine is replaced by the Type Builder and CLI, so its packages
		// are no longer needed after migrating.
		const { dependencies, devDependencies, peerDependencies } = await readPackageJson();
		const sliceMachinePackages = Object.keys({
			...dependencies,
			...devDependencies,
			...peerDependencies,
		}).filter((name) => name === "slice-machine-ui" || name.startsWith("@slicemachine/adapter-"));
		if (sliceMachinePackages.length > 0) {
			await removeDependencies(sliceMachinePackages);
		}
		console.info("Migrated slicemachine.config.json to prismic.config.json");
	}

	// initProject adds the local preview once the starter previews are gone.
	if (starterPreviews.length > 0) {
		await setSimulatorUrl(adapter.localSimulatorUrl, { repo, getToken, host });
		await Promise.all(
			starterPreviews.map((preview) => deletePreview(preview.id, { repo, getToken, host })),
		);
	}

	// Install dependencies and create framework files
	const packageJson = await readPackageJson();
	await adapter.initProject({ setup: !noSetup && !existingConfig });
	for (const { name, from, to } of getMajorDependencyUpdates(
		packageJson,
		await readPackageJson(),
	)) {
		console.info(
			`Updated ${name} from ${from} to ${to}. Check your code for breaking changes in the new version.`,
		);
	}

	// Run package manager install
	if (!noSetup) {
		try {
			console.info("Installing dependencies...");
			await installDependencies();
		} catch {
			console.warn(
				`Could not install dependencies. Run \`${await getInstallCommand()}\` to finish.\nThe rest of the setup is done, so you don't need to run \`prismic init\` again.`,
			);
		}
	}

	// Sync models from remote and generate types
	const [remote, local] = await Promise.all([
		getRemoteModels({ repo, getToken, host }),
		adapter.getModels(),
	]);
	const diff = diffModels(remote, local);

	if (isExistingProjectHandoff && connectedRepository.starter) {
		if (remote.customTypes.length === 0 && remote.slices.length === 0) {
			throw new CommandError(
				`Repository "${repo}" has no starter models. Use a repository created from the starter in the Prismic dashboard.`,
			);
		}
		await cleanupStarterProject(connectedRepository.starter);
	}

	const hasStarterModelChanges =
		isExistingProjectHandoff &&
		[diff.customTypes, diff.slices].some((ops) => ops.update.length > 0 || ops.delete.length > 0);

	if (!hasStarterModelChanges) {
		for (const notice of await adapter.writeModels(diff)) console.info(notice);
	}

	await adapter.generateTypes();
	await completeOnboardingSteps(["connectPrismic"], { repo, getToken, host }).catch(() => {});

	if (getLegacySlices(remote.customTypes).length > 0) {
		console.info("\nRun `prismic slice list --legacy` to find legacy slices to upgrade.");
	}

	if (hasStarterModelChanges) {
		console.warn(
			dedent`
				Local and remote models differ, so no model files were changed. The project is connected.

				Choose the source of truth:
				  prismic pull --force   Adopt remote models
				  prismic push --force   Keep local models
			`,
		);
	}

	if (isExistingProjectHandoff && connectedRepository.starter) {
		await completeStarterHandoff(adapter, connectedRepository.starter, {
			repo,
			getToken,
			host,
		});

		if (!hasStarterModelChanges) {
			console.info("\n---");
			console.info("\nYour project is ready! Here's what you can do next:");
			console.info("- Run `npm run dev` to start the development server");
			console.info(`- Open https://${repo}.${host}/builder to preview pages live`);
			console.info("\nStart building 🚀");
		}
	} else if (starterPreviews.length > 0) {
		console.info("\n---");
		console.info(`\nInitialized Prismic for repository "${repo}".`);
		console.info(
			`Run \`npm run dev\`, then open https://${repo}.${host}/builder to preview pages and edit models.`,
		);
	} else {
		console.info("\n---");
		console.info(`\nInitialized Prismic for repository "${repo}".`);
		console.info("Run `prismic type create <name>` to create a content type.");
		console.info("Run `prismic pull` to pull models from Prismic.");
	}

	// Printed last so it is the step the reader is left with.
	const setupInstructions = await adapter.getSetupInstructions();
	if (setupInstructions) console.info(`\n${setupInstructions}`);
});

function getStarterSha(previewUrl: string): string | undefined {
	return /^https:\/\/instant-start-nextjs-([0-9a-f]+)\.vercel\.app\//.exec(previewUrl)?.[1];
}

async function getProjectAdapter(): Promise<Adapter> {
	try {
		return await getAdapter();
	} catch (error) {
		if (!(error instanceof NoSupportedFrameworkError || error instanceof MissingPackageJson)) {
			throw error;
		}
		throw new CommandError(`
			No supported framework found. \`prismic init\` needs a Next.js, Nuxt, or SvelteKit project, or an empty folder.

			Do one of the following:
			  - Run this command inside an existing Next.js, Nuxt, or SvelteKit project.
			  - Run this command in an empty folder to start from the Next.js starter project.
			  - To create the repository now, run \`prismic repo create --framework <${FRAMEWORKS.join("|")}>\`.
			    Connect the project later with \`prismic init --repo <domain>\`.
		`);
	}
}

async function downloadStarter(sha: string, repo: string): Promise<void> {
	const starterRepository = "prismicio-community/instant-start-nextjs";
	// GitHub serves a fork's commits from the parent's URLs, so only a commit on main is trusted.
	const comparison = await fetch(
		`https://api.github.com/repos/${starterRepository}/compare/${sha}...main`,
	).catch(() => undefined);
	const { status } = comparison?.ok ? await comparison.json() : {};
	if (status !== "identical" && status !== "behind") {
		throw new CommandError(
			`Could not verify that starter commit ${sha} is on the main branch of ${starterRepository}. Run \`prismic init --repo ${repo}\` to try again.`,
		);
	}

	const response = await fetch(
		`https://codeload.github.com/${starterRepository}/tar.gz/${sha}`,
	).catch(() => undefined);
	if (!response?.ok) {
		throw new CommandError(
			`Could not download the starter project from ${starterRepository}. Run \`prismic init --repo ${repo}\` to try again.`,
		);
	}

	const archive = gunzipSync(await response.arrayBuffer());
	const readField = (offset: number, length: number) =>
		archive.toString("utf8", offset, offset + length).replace(/\0.*$/s, "");
	let offset = 0;
	let longName: string | undefined;
	while (offset + 512 <= archive.length && archive[offset] !== 0) {
		const name = readField(offset, 100);
		const prefix = readField(offset + 345, 155);
		const size = Number.parseInt(readField(offset + 124, 12), 8) || 0;
		const type = readField(offset + 156, 1);
		const start = offset + 512;
		offset = start + Math.ceil(size / 512) * 512;

		// GNU and pax archives store names longer than the header fields in an entry before the file.
		if (type === "L") longName = readField(start, size);
		if (type === "x") longName = /^\d+ path=(.*)$/m.exec(readField(start, size))?.[1];
		if (type === "L" || type === "x") continue;
		const fileName = (longName ?? (prefix ? `${prefix}/${name}` : name)).replace(/^[^/]*\//, "");
		longName = undefined;
		if (!["0", ""].includes(type)) continue;

		const path = resolve(fileName);
		if (!path.startsWith(process.cwd() + sep)) {
			throw new CommandError(`The starter project has an invalid file path: ${fileName}`);
		}
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, archive.subarray(start, start + size), { flag: "wx" }).catch((error) => {
			if (error.code !== "EEXIST") throw error;
		});
	}
}

async function isStarterPackage(starter: NonNullable<Repository["starter"]>): Promise<boolean> {
	const packageJson = await readPackageJson();
	const starterPackageName = starter.id.split("/").at(-1);
	return Boolean(starterPackageName && packageJson.name === starterPackageName);
}

async function completeStarterHandoff(
	adapter: Adapter,
	starter: NonNullable<Repository["starter"]>,
	config: { repo: string; getToken: typeof getToken; host: string },
): Promise<void> {
	try {
		const { results: previews } = await getPreviews(config);
		await Promise.all(
			previews
				.filter((preview) => preview.label === "Starter Preview")
				.map((preview) => deletePreview(preview.id, config)),
		);
		const hasDevelopmentPreview = previews.some(
			(preview) => preview.url === adapter.localPreviewUrl,
		);
		if (!hasDevelopmentPreview) {
			await addPreview(adapter.localPreviewConfig, config);
		}
	} catch (error) {
		await sentryCaptureError(error);
		console.error(
			`Could not configure the local preview. Run \`prismic preview add ${adapter.localPreviewUrl} --name ${adapter.localPreviewConfig.name}\` manually. Continuing.`,
		);
	}

	try {
		await setSimulatorUrl(adapter.localSimulatorUrl, config);
	} catch (error) {
		await sentryCaptureError(error);
		console.error(
			`Could not configure the local slice simulator. Run \`prismic preview set-simulator ${adapter.localSimulatorUrl}\` manually. Continuing.`,
		);
	}

	await completeOnboardingSteps(["instantStart_continueBuildingLocally"], config).catch(() => {});

	if (await isStarterPackage(starter)) {
		await updatePackageJsonName(config.repo);
	}
}

async function cleanupStarterProject(starter: NonNullable<Repository["starter"]>): Promise<void> {
	if (!(await isStarterPackage(starter))) return;

	const projectRoot = await findProjectRoot();
	await Promise.all([
		rm(new URL(".deployment", projectRoot), { recursive: true, force: true }),
		rm(new URL("documents", projectRoot), { recursive: true, force: true }),
	]);
}

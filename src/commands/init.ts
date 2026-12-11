import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { type Adapter, FRAMEWORKS, getAdapter, NoSupportedFrameworkError } from "../adapters";
import { getHost, getToken, reauthenticate } from "../auth";
import { DEFAULT_PRISMIC_HOST, env } from "../env";
import { addInstruction } from "../instructions";
import { CommandError, createCommand, exclusiveOptions, type CommandConfig } from "../lib/command";
import { MissingPackageJson, readPackageJson } from "../lib/packageJson";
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
	COMMIT_MODELS_NOTICE,
	type Config,
	createConfig,
	deleteLegacySliceMachineConfig,
	findProjectRoot,
	InvalidLegacySliceMachineConfigError,
	MissingPrismicConfigError,
	readConfig,
	readLegacySliceMachineConfig,
	updateConfig,
} from "../project";
import { createRepo } from "./repo-create";

const config = {
	name: "prismic init",
	description: `
		Initialize a new Prismic project by creating a repository and
		prismic.config.json file, and pulls models from Prismic into .prismic/.
		It does not write application code or install packages: it prints what
		to write and install, with reference code. The CLI generates a random
		domain for the new repository. The domain cannot be chosen or changed.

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
		lang: {
			type: "string",
			short: "l",
			description: "Master locale for a new repository (default: en-us)",
		},
		"no-browser": {
			type: "boolean",
			description: "Skip opening the browser automatically during login",
		},
		"no-setup": {
			type: "boolean",
			description: "Skip the integration instructions",
		},
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	exclusiveOptions(values, ["repo", "repo-name"]);
	const { repo: explicitRepo, lang, "no-browser": noBrowser, "no-setup": noSetup } = values;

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
			  - Run \`prismic gen setup\` to print what the website needs to integrate Prismic.
			  - Run \`prismic init --repo <domain>\` to connect the project to a different repository.
		`);
	}
	const isExistingProjectHandoff = existingConfig !== undefined && explicitRepo !== undefined;
	await assertWritableProjectRoot();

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

	let connectedRepository: Repository | undefined;
	if (repo) {
		connectedRepository = await getRepository({ repo, getToken, host }).catch((error) => {
			if (!(error instanceof ForbiddenRequestError)) throw error;
			throw new CommandError(
				`Repository "${repo}" not found in your account. Check the name or request access to the repository.`,
			);
		});
	}

	let adapter: Adapter;
	try {
		adapter = await getAdapter();
	} catch (error) {
		if (!(error instanceof NoSupportedFrameworkError || error instanceof MissingPackageJson)) {
			throw error;
		}
		throw new CommandError(`
			No supported framework found. \`prismic init\` needs a Next.js, Nuxt, or SvelteKit project.

			Do one of the following:
			  - Run this command inside an existing Next.js, Nuxt, or SvelteKit project.
			  - Create the project first, then run \`prismic init\` again.
			  - To create the repository now, run \`prismic repo create --framework <${FRAMEWORKS.join("|")}>\`.
			    Connect the project later with \`prismic init --repo <domain>\`.
		`);
	}

	// The editor shows code snippets for the repository's framework.
	const isTypeBuilderEnabled =
		env.PRISMIC_TYPE_BUILDER_ENABLED ?? connectedRepository?.quotas?.sliceMachineEnabled;
	if (
		repo &&
		connectedRepository &&
		(!isTypeBuilderEnabled || connectedRepository.framework !== adapter.id)
	) {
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

	if (!repo) {
		repo = await createRepo({
			name: values["repo-name"],
			lang,
			framework: adapter.id,
			host,
		});
		console.info(`Created repository: ${repo}`);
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
	} catch {
		throw new CommandError("Failed to create prismic.config.json.");
	}

	if (legacySliceMachineConfig) {
		try {
			await deleteLegacySliceMachineConfig();
		} catch {}
		// Slice Machine is replaced by the Type Builder and CLI, so its packages
		// are no longer needed after migrating.
		const { dependencies, devDependencies, peerDependencies } = await readPackageJson().catch(
			() => ({}) as Awaited<ReturnType<typeof readPackageJson>>,
		);
		const sliceMachinePackages = Object.keys({
			...dependencies,
			...devDependencies,
			...peerDependencies,
		}).filter((name) => name === "slice-machine-ui" || name.startsWith("@slicemachine/adapter-"));
		if (sliceMachinePackages.length > 0) {
			addInstruction(
				"slice-machine",
				`## Remove Slice Machine\n\nUninstall ${sliceMachinePackages.map((name) => `\`${name}\``).join(", ")} and remove the \`slicemachine\` script from package.json. The models now live in \`.prismic/\`, so the old \`model.json\` and \`index.json\` model files can be deleted.`,
			);
		}
		console.info("Migrated slicemachine.config.json to prismic.config.json");
	}

	// Sync models from remote and generate types
	const [remote, local] = await Promise.all([
		getRemoteModels({ repo, getToken, host }),
		adapter.getModels(),
	]);
	const diff = diffModels(remote, local);

	if (isExistingProjectHandoff && connectedRepository?.starter) {
		if (remote.customTypes.length === 0 && remote.slices.length === 0) {
			throw new CommandError(
				`Repository "${repo}" has no starter models. Use a repository created from the starter in the Prismic dashboard.`,
			);
		}
	}

	const hasStarterModelChanges =
		isExistingProjectHandoff &&
		[diff.customTypes, diff.slices].some((ops) => ops.update.length > 0 || ops.delete.length > 0);

	if (!hasStarterModelChanges) {
		for (const notice of await adapter.writeModels(diff)) console.info(notice);
	}

	if (remote.customTypes.length + remote.slices.length > 0) await adapter.generateTypes();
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

	if (isExistingProjectHandoff && connectedRepository?.starter) {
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
	} else {
		console.info("\n---");
		console.info(`\nInitialized Prismic for repository "${repo}".`);
		console.info("Run `prismic type create <name>` to create a content type.");
		console.info("Run `prismic pull` to pull models from Prismic.");
	}
	console.info(COMMIT_MODELS_NOTICE);

	if (!noSetup && !existingConfig) adapter.addSetupInstructions();
});

// Checked before any remote change, so a failure leaves the repository untouched.
async function assertWritableProjectRoot(): Promise<void> {
	const root = await findProjectRoot();
	try {
		await access(root, constants.W_OK);
	} catch {
		throw new CommandError(`Cannot write to the project root (${fileURLToPath(root)}).`);
	}
}

async function isStarterPackage(starter: NonNullable<Repository["starter"]>): Promise<boolean> {
	const packageJson = await readPackageJson().catch(() => undefined);
	if (!packageJson) return false;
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
		addInstruction(
			"starter",
			`## Finish the starter handoff\n\nThis project came from a Prismic starter. Delete its \`.deployment/\` and \`documents/\` folders, set \`name\` in package.json to \`${config.repo}\`, and delete the starter's old model files (\`customtypes/*/index.json\`, \`slices/*/model.json\`); the models now live in \`.prismic/\`. The starter already has its slice components and pages: for the slice and page sections in this output, check the existing code and only fill gaps.`,
		);
	}
}

import { FRAMEWORKS, getAdapter, NoSupportedFrameworkError } from "../adapters";
import { getHost, getToken, onUnauthorized, reauthenticate } from "../auth";
import { detectAgent } from "../lib/ai";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import { MissingPackageJson } from "../lib/packageJson";
import { createRepository, enableTypeBuilder, setRepositoryName } from "../lib/prismic/client";
import { completeOnboardingSteps } from "../lib/prismic/onboarding";

const config = {
	name: "prismic repo create",
	description: `
		Create a new Prismic repository, seeded with the models and pages of a
		starter project.

		Prismic generates a random domain, shown in the output. The domain cannot
		be chosen or changed. --name sets only the display name, which
		\`prismic repo set-name\` can change later.

		When not logged in, the repository is created in a guest account, so
		you can try Prismic before signing up. The account is disabled after a couple
		of days and deleted two weeks later. To keep the repository, claim the
		account with the link this command prints.

		Use --empty to create a repository with no models, pages, or starter
		preview.
	`,
	options: {
		name: { type: "string", short: "n", description: "Display name for the repository" },
		empty: { type: "boolean", description: "Create the repository without starter content" },
		lang: {
			type: "string",
			short: "l",
			description: "Master locale for the new repository",
			deprecated:
				"New repositories use the starter's locale, en-us. To add a locale, run `prismic locale add <code>`.",
		},
		framework: {
			type: "string",
			short: "f",
			description: `Framework the repository is for: ${FRAMEWORKS.join(", ")} (default: detected from the project)`,
		},
		host: { type: "string", description: "Prismic host to use, e.g. eu.prismic.io" },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	const adapter = await getAdapter().catch((error) => {
		if (error instanceof NoSupportedFrameworkError || error instanceof MissingPackageJson) return;
		throw error;
	});
	const { name, empty, framework = adapter?.id } = values;
	if (framework && !FRAMEWORKS.includes(framework)) {
		throw new CommandError(
			`Unsupported framework "${framework}". Use one of: ${FRAMEWORKS.join(", ")}.`,
		);
	}

	const host = await getHost();
	if (!process.env.CI && !(await getToken())) await reauthenticate({ guest: true });
	const domain = await createRepo({ name, empty, host });
	console.info(`Repository created: ${domain}`);
	console.info(`URL: https://${domain}.${host}/`);

	// The editor shows code snippets for the repository's framework.
	if (framework) {
		await enableTypeBuilder(framework, { repo: domain, getToken, host, onUnauthorized });
	}
});

export async function createRepo(config: {
	name?: string;
	empty?: boolean;
	host: string;
}): Promise<string> {
	const { name, empty, host } = config;

	const agent = detectAgent();
	console.info("Creating repository...");
	const repo = await createRepository({ empty, agent, getToken, host, onUnauthorized });
	const repoConfig = { repo, getToken, host, onUnauthorized };

	if (name) {
		// The repository exists, so a naming failure must not hide its domain.
		await setRepositoryName(name, repoConfig).catch(() => {
			console.warn(
				`Could not set the repository's name. Run \`prismic repo set-name <name> --repo ${repo}\` to set it.`,
			);
		});
	}

	await completeOnboardingSteps(["createPrismicProject"], repoConfig).catch(() => {});

	return repo;
}

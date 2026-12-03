import { FRAMEWORKS, getAdapter } from "../adapters";
import { getHost, getToken, onUnauthorized, reauthenticate } from "../auth";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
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
	`,
	options: {
		name: { type: "string", short: "n", description: "Display name for the repository" },
		lang: {
			type: "string",
			short: "l",
			description: "Master locale for the new repository",
			deprecated: "New repositories use the starter's locale, en-us.",
		},
		framework: {
			type: "string",
			short: "f",
			description: `Framework the repository is for: ${FRAMEWORKS.join(", ")} (default: detected from the project)`,
		},
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	const adapter = await getAdapter().catch(() => undefined);
	const { name, framework = adapter?.id } = values;
	if (framework && !FRAMEWORKS.includes(framework)) {
		throw new CommandError(
			`Unsupported framework "${framework}". Use one of: ${FRAMEWORKS.join(", ")}.`,
		);
	}

	const host = await getHost();
	if (!process.env.CI && !(await getToken())) await reauthenticate({ guest: true });
	const domain = await createRepo({ name, framework, host });

	console.info(`Repository created: ${domain}`);
	console.info(`URL: https://${domain}.${host}/`);
	if (!adapter) {
		console.info(
			`Run \`prismic init --repo ${domain}\` in an empty folder to download its starter project.`,
		);
	}
});

export async function createRepo(config: {
	name?: string;
	framework?: string;
	host: string;
}): Promise<string> {
	const { name, framework, host } = config;

	const repo = await createRepository({ getToken, host, onUnauthorized });
	const repoConfig = { repo, getToken, host, onUnauthorized };

	if (name) await setRepositoryName(name, repoConfig);
	// The editor shows code snippets for the repository's framework.
	if (framework) await enableTypeBuilder(framework, repoConfig);

	await completeOnboardingSteps(["createPrismicProject"], repoConfig).catch(() => {});

	return repo;
}

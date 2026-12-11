import { getAdapter } from "../adapters";
import { getHost, getToken, onUnauthorized } from "../auth";
import { addInstruction } from "../instructions";
import { createCommand, type CommandConfig } from "../lib/command";
import { getUserEnvironments, InvalidEnvironmentError } from "../lib/prismic/environments";
import { getRepositoryName } from "../project";

const config = {
	name: "prismic env set",
	description: "Set the active environment.",
	positionals: {
		environment: { description: "Environment domain", required: true },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ positionals }) => {
	const [environment] = positionals;

	const repo = await getRepositoryName();
	const host = await getHost();
	const environments = await getUserEnvironments({ repo, getToken, host, onUnauthorized });

	const validEnvironment = environments.some((env) => env.domain === environment);
	if (!validEnvironment) throw new InvalidEnvironmentError(environment, environments, repo);

	const { environmentEnvVarName } = await getAdapter();
	const change =
		environment === repo
			? `Remove the \`${environmentEnvVarName}\` environment variable so the website uses the production environment "${repo}".`
			: `Set the \`${environmentEnvVarName}\` environment variable to \`${environment}\` in the website's local environment file (reference: \`.env.local\`). Use the framework's prefix for variables the browser reads, such as \`NEXT_PUBLIC_${environmentEnvVarName}\`. The Prismic client module must read it as the repository name; the CLI reads it from \`.env.local\` or \`.env\`.`;
	addInstruction("environment", `## Select the environment\n\n${change}`);
});

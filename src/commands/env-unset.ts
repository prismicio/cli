import { getAdapter } from "../adapters";
import { addInstruction } from "../instructions";
import { createCommand, type CommandConfig } from "../lib/command";
import { getRepositoryName } from "../project";

const config = {
	name: "prismic env unset",
	description: "Reset the active environment to the production environment.",
} satisfies CommandConfig;

export default createCommand(config, async () => {
	const repo = await getRepositoryName();
	const { environmentEnvVarName } = await getAdapter();
	addInstruction(
		"environment",
		`## Select the environment\n\nRemove the \`${environmentEnvVarName}\` environment variable (with any framework prefix) from the website's environment files so it uses the production environment "${repo}".`,
	);
});

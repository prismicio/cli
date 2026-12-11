import { getAdapter } from "../adapters";
import { createCommand, type CommandConfig } from "../lib/command";

const config = {
	name: "prismic gen setup",
	description: `
		Print what a website needs to integrate Prismic, with reference code:
		packages, the Prismic client, previews, the slice simulator, and
		content updates. The CLI does not write these files.
	`,
} satisfies CommandConfig;

export default createCommand(config, async () => {
	const adapter = await getAdapter();
	adapter.addSetupInstructions();
	await adapter.generateTypes();
});

import { getAdapter } from "../adapters";
import { createCommand, type CommandConfig } from "../lib/command";

const config = {
	name: "prismic gen types",
	description: `
		Print TypeScript types for slices and content types.
		Save the output as the project's types file, such as prismicio-types.d.ts.
	`,
} satisfies CommandConfig;

export default createCommand(config, async () => {
	const adapter = await getAdapter();
	process.stdout.write(`${await adapter.getTypes()}\n`);
});

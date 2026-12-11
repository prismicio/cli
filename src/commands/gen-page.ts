import { getAdapter } from "../adapters";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";

const config = {
	name: "prismic gen page",
	description: `
		Print what the page of a page type needs: its route, how to fetch its
		document, and its fields. The CLI does not write the page.

		Uses the type's route in prismic.config.json.
	`,
	positionals: {
		"type-id": { description: "ID of the page type", required: true },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ positionals }) => {
	const [id] = positionals;

	const adapter = await getAdapter();
	const { model } = await adapter.getCustomType(id);
	if (model.format !== "page") {
		throw new CommandError(`"${id}" is not a page type.`);
	}

	const notice = await adapter.addPageInstructions(model);
	if (notice) console.info(notice);
});

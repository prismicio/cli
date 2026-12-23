import { getAdapter } from "../adapters";
import { createCommand, type CommandConfig } from "../lib/command";

const config = {
	name: "prismic slice remove",
	description: "Remove a slice and disconnect it from every type.",
	positionals: {
		id: { description: "ID of the slice", required: true },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ positionals }) => {
	const [id] = positionals;

	const adapter = await getAdapter();
	await adapter.getSlice(id);

	for (const { model } of await adapter.getCustomTypes()) {
		let isConnected = false;
		for (const field of Object.values(model.json).flatMap((tab) => Object.values(tab))) {
			if (field.type !== "Slices" || field.config?.choices?.[id]?.type !== "SharedSlice") continue;
			delete field.config.choices[id];
			isConnected = true;
		}
		if (!isConnected) continue;
		await adapter.updateCustomType(model);
		console.info(`Disconnected slice "${id}" from "${model.id}"`);
	}
	await adapter.deleteSlice(id);
	await adapter.generateTypes();

	console.info(`Slice removed: ${id}`);
});

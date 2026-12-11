import { getAdapter } from "../adapters";
import { addInstruction } from "../instructions";
import { createCommand, type CommandConfig } from "../lib/command";

const config = {
	name: "prismic gen slice-index",
	description: "Print which slice components the slice components map must contain.",
} satisfies CommandConfig;

export default createCommand(config, async () => {
	const adapter = await getAdapter();
	const slices = await adapter.getSlices();
	const keys = slices.map(({ model }) => `- \`${model.id}\` ("${model.name}")`).join("\n");
	addInstruction(
		"slice-index",
		`## Slice components map\n\nThe map that pages pass to the slice zone must have exactly these keys, each mapped to the slice's component:\n${keys || "- (no slices)"}`,
	);
});

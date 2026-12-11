const instructions = new Map<string, string>();

// Commands queue the code changes the agent must make. They are printed once,
// after the command's own output, so a command that changes several models
// prints one list.
export function addInstruction(key: string, markdown: string): void {
	instructions.delete(key);
	instructions.set(key, markdown.trim());
}

export function printInstructions(): void {
	if (instructions.size === 0) return;
	const sections = [...instructions.values()];
	console.info(
		[
			"",
			"---",
			"",
			"# Code changes for you to make",
			"",
			"The CLI writes only the Prismic model files in `.prismic/` and `prismic.config.json`, never application code. Make the changes below yourself, adapted to this project's framework, language, file layout, and conventions. The reference code is Next.js (App Router, TypeScript, Cache Components): use it as is in such a project, and translate it otherwise.",
			"",
			...sections.flatMap((section) => [section, ""]),
		].join("\n"),
	);
	instructions.clear();
}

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
	const sections = [...instructions].sort(
		([a], [b]) => Number(b === "setup") - Number(a === "setup"),
	);
	console.info(
		[
			"",
			"---",
			"",
			"# Code changes for you to make",
			"",
			"The CLI changed only Prismic model files, not application code. Make these changes yourself, adapted to this project; the reference code is Next.js (App Router, TypeScript, Cache Components).",
			"",
			...sections.flatMap(([, section]) => [section, ""]),
		].join("\n"),
	);
	instructions.clear();
}

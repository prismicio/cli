import { createHash } from "node:crypto";

import { isAgnosticReference } from "./adapters/reference";
import { INSTRUCTIONS_STATE_PATH } from "./config";
import { readJsonFile, writeFileRecursive } from "./lib/file";

const instructions = new Map<string, string>();

const AGNOSTIC_HEADER =
	"The CLI changed only Prismic model files. Make these changes in the application code yourself, in the project's own framework and language: they are requirements, not code. `prismic docs view integrate` explains each one with protocols that work in any language.";

const HEADER =
	"The CLI changed only Prismic model files, not application code. Make these changes yourself, adapted to this project; the reference code is Next.js (App Router, TypeScript, Cache Components). For other frameworks and languages, `prismic docs view integrate` explains each requirement without an SDK.";

const CHECK_AGAIN =
	"When the code changes are made, build and start the site as it runs in production, and run `npx prismic check <site URL>` again: done means it ends with `DONE`. A publish test that passed earlier still counts while the routes, the caching, and the webhooks stay the same.";

// `PRISMIC_REFERENCE_MODE=nextjs` prints inline Next.js reference code, for comparison.
const header = () => (isAgnosticReference() ? AGNOSTIC_HEADER : HEADER);

// Commands queue the code changes the agent must make. They are printed once,
// after the command's own output, so a command that changes several models
// prints one list.
export function addInstruction(key: string, markdown: string): void {
	instructions.delete(key);
	instructions.set(key, markdown.trim());
}

// With a task ID, sections already printed unchanged for that task become a
// one-line pointer, so chained commands don't repeat them.
export async function printInstructions(taskId?: string): Promise<void> {
	if (instructions.size === 0) return;
	const sections = [...instructions].sort(
		([a], [b]) => Number(b === "setup") - Number(a === "setup"),
	);
	instructions.clear();

	const state: Record<string, Record<string, string>> = taskId
		? await readJsonFile<Record<string, Record<string, string>>>(INSTRUCTIONS_STATE_PATH).catch(
				() => ({}),
			)
		: {};
	const printed = (taskId && state[taskId]) || {};
	const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
	const isPrinted = (key: string, text: string) => key !== "setup" && printed[key] === hash(text);

	const output = [
		"",
		"---",
		"",
		"# Code changes for you to make",
		"",
		isPrinted("header", header())
			? "Model-only changes, as explained earlier in this task. Make them in the application code."
			: header(),
		"",
		...sections.flatMap(([key, section]) => {
			if (!isPrinted(key, section)) return [section, ""];
			const title = section.match(/^#+ (.*)$/m)?.[1] ?? key;
			if (key === "types") {
				return [
					`Unchanged: ${title}. The models changed again, so run it again: \`npx prismic gen types > prismicio-types.d.ts\``,
					"",
				];
			}
			return [`Unchanged: ${title}. See the earlier output for this task.`, ""];
		}),
	];
	// A model change isn't done until the site passes the check again; setup says so in its own steps.
	if (!sections.some(([key]) => key === "setup")) output.push(CHECK_AGAIN, "");
	console.info(output.join("\n"));

	if (!taskId) return;
	printed.header = hash(header());
	for (const [key, section] of sections) printed[key] = hash(section);
	delete state[taskId];
	state[taskId] = printed;
	const recent = Object.fromEntries(Object.entries(state).slice(-20));
	await writeFileRecursive(INSTRUCTIONS_STATE_PATH, JSON.stringify(recent)).catch(() => {});
}

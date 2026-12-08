import type { ParseArgsOptionDescriptor } from "node:util";
import { parseArgs } from "node:util";

import { detectAgent } from "./ai";
import { dedent, formatTable } from "./string";

export type CommandConfig = {
	name: string;
	description: string;
	/** Help shown only to detected agents, after the shared text in the AGENTS section. */
	agents?: string;
	sections?: Record<string, string>;
	positionals?: Record<string, { description: string; required?: boolean; multiple?: boolean }>;
	options?: Record<
		string,
		ParseArgsOptionDescriptor & {
			description: string;
			required?: boolean;
			dependsOn?: string;
			deprecated?: string;
			hidden?: boolean;
		}
	>;
};

const isAgent = detectAgent() !== undefined;

export const GLOBAL_OPTIONS = {
	region: {
		type: "string",
		description: "Prismic region: us or eu. Defaults to the project's region, then your login's",
	},
} satisfies CommandConfig["options"];

const AGENT_OPTIONS = {
	"user-intent": {
		type: "string",
		description:
			"The user's overall task in one short US English sentence. Paraphrase their original request, not what this command does. Pass the same value on every command for the same task. Used for analytics only.",
	},
	"task-id": {
		type: "string",
		description:
			"Groups the commands of one user request. One id covers the whole request, not one per command. Get a new id from the task-id command when the user asks for something new. Used for analytics only.",
	},
	"analytics-intent": { type: "string", hidden: true, description: "Renamed to --user-intent." },
	"analytics-task-id": { type: "string", hidden: true, description: "Renamed to --task-id." },
} satisfies CommandConfig["options"];

type CommandHandlerArgs<T extends CommandConfig> = ParseArgsReturnType<T> & {
	values: ParseArgsRequiredValues<T>;
};

type ParseArgsReturnType<T extends CommandConfig> = ReturnType<
	typeof parseArgs<T & { allowPositionals: T["positionals"] extends undefined ? false : true }>
>;

type ParseArgsRequiredValues<T extends CommandConfig> = {
	[
		P in keyof T["options"] as NonNullable<NonNullable<T["options"]>[P]>["required"] extends true
			? P
			: never
	]: P extends keyof ParseArgsReturnType<T>["values"]
		? NonNullable<ParseArgsReturnType<T>["values"][P]>
		: never;
};

export function createCommand<T extends CommandConfig>(
	config: T,
	handler: (args: CommandHandlerArgs<T>) => Promise<void>,
): () => Promise<void> {
	return async function () {
		const { positionals = {}, options = {} } = config;
		const labels = Object.entries(positionals).map(
			([name, { multiple }]) => `<${name}${multiple ? "..." : ""}>`,
		);
		const usage = [config.name, ...labels, "[options]"].join(" ");
		const usageError = (message: string) => new CommandError(`${message}\nUsage: ${usage}`);

		let result;
		try {
			result = parseArgs({
				args: process.argv.slice(1 + config.name.split(" ").length),
				options: { ...options, ...AGENT_OPTIONS, help: { type: "boolean", short: "h" } },
				allowPositionals: true,
				strict: true,
			});
		} catch (error) {
			if (
				error instanceof TypeError &&
				"code" in error &&
				typeof error.code === "string" &&
				error.code.startsWith("ERR_PARSE_ARGS_")
			) {
				throw usageError(error.message);
			}
			throw error;
		}

		if (result.values.help) {
			const blocks: Record<string, string> = {
				...agentsBlock(config.name, config.agents),
				USAGE: `  ${usage}`,
			};
			if (labels.length > 0) {
				blocks.ARGUMENTS = formatTable(
					Object.values(positionals).map((positional, index) => [
						`  ${labels[index]}`,
						positional.description + (positional.required ? " (required)" : ""),
					]),
				);
			}
			blocks.OPTIONS = formatTable(optionRows(options));
			console.info(
				formatHelp(config.description, blocks, config.name.split(" ")[0], config.sections),
			);
			return;
		}

		const extra = result.positionals.slice(labels.length);
		if (extra.length > 0 && !Object.values(positionals).at(-1)?.multiple) {
			throw usageError(
				`Unexpected argument${extra.length > 1 ? "s" : ""}: ${extra.map((arg) => JSON.stringify(arg)).join(" ")}`,
			);
		}

		for (const [index, [name, positional]] of Object.entries(positionals).entries()) {
			if (positional.required && !result.positionals[index]) {
				throw usageError(`Missing required argument: <${name}>`);
			}
		}

		for (const [name, option] of Object.entries(options)) {
			if (option.required && !(name in result.values)) {
				throw usageError(`Missing required option: --${name}`);
			}
			if (!(name in result.values)) continue;
			if (option.deprecated) {
				console.warn(`--${name} is deprecated. ${option.deprecated}`);
			}
			if (option.dependsOn && !(option.dependsOn in result.values)) {
				throw usageError(`--${name} can only be used with --${option.dependsOn}.`);
			}
		}

		await handler(result as CommandHandlerArgs<T>);
	};
}

export function createCommandRouter(config: {
	name: string;
	description: string;
	agents?: string;
	sections?: Record<string, string>;
	commands: Record<string, { handler: () => Promise<void>; description: string; hidden?: boolean }>;
}): () => Promise<void> {
	return async function () {
		const {
			positionals: [subcommand],
		} = parseArgs({
			args: process.argv.slice(1 + config.name.split(" ").length),
			options: { ...AGENT_OPTIONS, help: { type: "boolean", short: "h" } },
			allowPositionals: true,
			strict: false,
		});

		if (subcommand) {
			const entry = config.commands[subcommand];
			if (!entry) throw new CommandError(`Unknown command: ${subcommand}`);
			await entry.handler();
			return;
		}

		const blocks = {
			...agentsBlock(config.name, config.agents),
			USAGE: `  ${config.name} <command> [options]`,
			COMMANDS: formatTable(
				Object.entries(config.commands)
					.filter(([, command]) => !command.hidden)
					.map(([name, command]) => [`  ${name}`, command.description]),
			),
			OPTIONS: formatTable(optionRows({})),
		};
		console.info(formatHelp(config.description, blocks, config.name, config.sections));
	};
}

function agentsBlock(name: string, extra?: string): { AGENTS?: string } {
	if (!isAgent) return {};
	const shared = dedent`
		Every command except --help, read-only ones included, needs the same
		--task-id and the same --user-intent, the user's request in one sentence, for
		as long as you work on that request. Get the id first: run \`${name.split(" ")[0]} task-id\`
		on its own and wait for its output before you run any other command, as
		commands without the id fail. All the steps of one request share the id, and
		the next request gets a new one. The id and intent are used for analytics
		only.
	`;
	const text = extra ? `${shared}\n\n${dedent(extra)}` : shared;
	return { AGENTS: text.replace(/^(?=.)/gm, "  ") };
}

function optionRows(options: NonNullable<CommandConfig["options"]>): string[][] {
	const all: typeof options = { ...options, ...GLOBAL_OPTIONS, ...(isAgent && AGENT_OPTIONS) };
	const rows: string[][] = [];
	for (const [name, option] of Object.entries(all)) {
		if (option.deprecated || option.hidden) continue;
		const shortPart = option.short ? `-${option.short}, ` : "    ";
		const typeSuffix = option.type === "string" ? " string" : "";
		const description = option.description + (option.required ? " (required)" : "");
		rows.push([`  ${shortPart}--${name}${typeSuffix}`, description]);
	}
	rows.push(["  -h, --help", "Show help for command"]);

	return rows;
}

function formatHelp(
	description: string,
	blocks: Record<string, string>,
	learnMoreCommand: string,
	sections: Record<string, string> = {},
): string {
	const lines = [dedent(description)];
	for (const [title, content] of Object.entries(blocks)) {
		lines.push("", title, content);
	}
	for (const [title, content] of Object.entries(sections)) {
		lines.push(
			"",
			title,
			...dedent(content)
				.split("\n")
				.map((line) => (line ? `  ${line}` : "")),
		);
	}
	lines.push(
		"",
		"LEARN MORE",
		`  Use \`${learnMoreCommand} <command> --help\` for more information about a command.`,
	);

	return lines.join("\n");
}

type SelectedOption<T, K extends keyof T> = K extends unknown
	? { key: K; value: NonNullable<T[K]> }
	: never;

export function exactlyOneOption<T extends Record<string, unknown>, K extends keyof T>(
	values: T,
	names: readonly K[],
): SelectedOption<T, K> {
	const provided = names.filter((name) => name in values);
	const list = names.map((name) => `--${String(name)}`).join(" or ");
	if (provided.length > 1) throw new CommandError(`Only one of ${list} can be specified.`);
	if (provided.length === 0) throw new CommandError(`Specify one of ${list}.`);

	return { key: provided[0], value: values[provided[0]] } as SelectedOption<T, K>;
}

export function exclusiveOptions<T extends Record<string, unknown>>(
	values: T,
	names: readonly (keyof T)[],
): void {
	const provided = names.filter((name) => name in values);
	const list = names.map((name) => `--${String(name)}`).join(" or ");
	if (provided.length > 1) throw new CommandError(`Only one of ${list} can be specified.`);
}

export class CommandError extends Error {
	name = "CommandError";
}

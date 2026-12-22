import * as z from "zod/mini";

import { FRAMEWORKS, getAdapter } from "../adapters";
import { getHost, getToken, onUnauthorized, reauthenticate } from "../auth";
import { detectAgent } from "../lib/ai";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import { createRepository } from "../lib/prismic/client";
import { completeOnboardingSteps } from "../lib/prismic/onboarding";
import { BadRequestError } from "../lib/request";

const config = {
	name: "prismic repo create",
	description: `
		Create a new Prismic repository with starter content: a published
		Homepage, its content types, and its slices. Use --empty to start without it.

		Prismic generates a random domain, shown in the output. The domain cannot
		be chosen or changed. --name sets only the display name, which
		\`prismic repo set-name\` can change later.

		When not logged in, the repository is created in a guest account, so
		you can try Prismic before signing up. The account is disabled after a couple
		of days and deleted two weeks later. To keep the repository, claim the
		account with the link this command prints.
	`,
	options: {
		name: { type: "string", short: "n", description: "Display name for the repository" },
		lang: {
			type: "string",
			short: "l",
			description: "Master locale for the new repository (default: en-us)",
		},
		empty: { type: "boolean", description: "Create the repository without starter content" },
		framework: {
			type: "string",
			short: "f",
			description: `Framework the repository is for: ${FRAMEWORKS.join(", ")} (default: detected from the project)`,
		},
		host: { type: "string", description: "Prismic host to use, e.g. eu.prismic.io" },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	const adapter = await getAdapter().catch(() => undefined);
	const { name, lang, empty, framework = adapter?.id } = values;
	if (!framework) {
		throw new CommandError(`
			No supported framework found. The CLI needs a Next.js, Nuxt, or SvelteKit project to work with a repository.

			Do one of the following:
			  - Run this command inside an existing Next.js, Nuxt, or SvelteKit project.
			  - Create the project first, then run \`prismic init\` to create and connect a repository.
			  - Pass --framework <${FRAMEWORKS.join("|")}> to create the repository now.
			    You still need a compatible project to use it. Connect one later with \`prismic init --repo <domain>\`.
		`);
	}
	if (!FRAMEWORKS.includes(framework)) {
		throw new CommandError(
			`Unsupported framework "${framework}". Use one of: ${FRAMEWORKS.join(", ")}.`,
		);
	}

	const host = await getHost();
	if (!process.env.CI && !(await getToken())) await reauthenticate({ guest: true });
	const domain = await createRepo({ name, lang, empty, framework, host });

	console.info(`Repository created: ${domain}`);
	console.info(`URL: https://${domain}.${host}/`);
});

export async function createRepo(config: {
	name: string | undefined;
	lang: string | undefined;
	empty: boolean | undefined;
	framework: string;
	host: string;
}): Promise<string> {
	const { host } = config;

	const repo = await createRepository({
		...config,
		agent: detectAgent(),
		getToken,
		onUnauthorized,
	}).catch((error) => {
		if (!(error instanceof BadRequestError)) throw error;
		const body = z.safeParse(z.object({ message: z.string() }), error.body);
		throw body.success ? new CommandError(body.data.message) : error;
	});

	await completeOnboardingSteps(["createPrismicProject"], {
		repo,
		getToken,
		host,
		onUnauthorized,
	}).catch(() => {});

	return repo;
}

import { getActiveRepositoryName, getAdapter } from "../adapters";
import { getHost, getToken, onUnauthorized } from "../auth";
import { CommandError, createCommand, type CommandConfig } from "../lib/command";
import { addPreview, deletePreview, getPreviews, setSimulatorUrl } from "../lib/prismic/client";

const STARTER_PREVIEW_HOST = /^prismic-starter-next-[a-z0-9]+\.vercel\.app$/;

const config = {
	name: "prismic connect",
	description: `
		Connect a Prismic repository to this project's development server.

		Points the repository's preview and slice simulator at the local server,
		and removes the shared starter preview. Model editing in the Page Builder
		is locked until the repository is connected to a project.

		Start the development server (for example \`npm run dev\`) before running
		this command.
	`,
	options: {
		repo: { type: "string", short: "r", description: "Repository or environment domain" },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	const adapter = await getAdapter();
	const { repo = await getActiveRepositoryName() } = values;

	const simulatorUrl = adapter.localSimulatorUrl;
	const isServing = await fetch(simulatorUrl, { signal: AbortSignal.timeout(10_000) })
		.then((response) => response.ok)
		.catch(() => false);
	if (!isServing) {
		throw new CommandError(
			`Could not reach ${simulatorUrl}. Start your development server (for example \`npm run dev\`), then run \`prismic connect\` again.`,
		);
	}

	const host = await getHost();
	const clientConfig = { repo, getToken, host, onUnauthorized };

	await setSimulatorUrl(simulatorUrl, clientConfig);

	const { results: previews } = await getPreviews(clientConfig);
	if (!previews.some((preview) => preview.url === adapter.localPreviewUrl)) {
		await addPreview(adapter.localPreviewConfig, clientConfig);
	}
	await Promise.all(
		previews
			.filter((preview) => STARTER_PREVIEW_HOST.test(URL.parse(preview.url)?.hostname ?? ""))
			.map((preview) => deletePreview(preview.id, clientConfig)),
	);

	console.info(`Connected repository "${repo}" to ${adapter.localPreviewConfig.websiteURL}.`);
	console.info(`Edit models and preview pages at https://${repo}.${host}/builder`);
});

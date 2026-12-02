import { getApiUrl, getGuest, getHost, getToken, onUnauthorized } from "../auth";
import { openBrowser } from "../lib/browser";
import { createCommand, type CommandConfig } from "../lib/command";
import { stringify } from "../lib/json";
import { isInvalidAuthContextError } from "../lib/prismic/auth";
import { createGuestLink, getRepository, getRepositoryApiAccess } from "../lib/prismic/client";
import { getRepositoryName } from "../project";

const config = {
	name: "prismic repo view",
	description: `
		View details of a Prismic repository.

		By default, this command reads the repository from prismic.config.json at the
		project root.

		On a guest account, --web logs you in before it opens the repository.
	`,
	options: {
		web: { type: "boolean", short: "w", description: "Open repository in browser" },
		path: {
			type: "string",
			dependsOn: "web",
			description: "Page of the repository to open with --web (e.g. builder/upcoming/<release-id>)",
		},
		"no-browser": {
			type: "boolean",
			dependsOn: "web",
			description: "Print the link without opening the browser",
		},
		json: { type: "boolean", description: "Output as JSON" },
		repo: { type: "string", short: "r", description: "Repository domain" },
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	const { repo = await getRepositoryName(), web, path = "", json } = values;

	const host = await getHost();
	const url = `https://${repo}.${host}/`;

	if (web) {
		const page = url + path.replace(/^\/+/, "");
		let link = page;
		if (await getGuest()) {
			({ url: link } = await createGuestLink({
				apiUrl: getApiUrl(host),
				redirectUri: page,
				getToken,
				onUnauthorized,
			}));
		}
		if (values["no-browser"]) {
			console.info(link);
			return;
		}
		// openBrowser() runs a shell, so a link can't contain shell syntax,
		// including cmd.exe's %NAME%.
		if (/^https:\/\/[\w\-.:/?=&~+]+$/.test(link) && URL.canParse(link)) {
			openBrowser(new URL(link));
		}
		console.info(`Opening ${link}`);
		return;
	}

	const [repository, syncState] = await Promise.all([
		getRepository({ repo, getToken, host, onUnauthorized }),
		getRepositoryApiAccess({ repo, getToken, host, onUnauthorized }).catch((error) => {
			if (!isInvalidAuthContextError(error)) throw error;
		}),
	]);

	if (json) {
		console.info(
			stringify({
				domain: repo,
				name: repository.name ?? null,
				url,
				apiAccess: syncState?.repository.api_access ?? null,
			}),
		);
		return;
	}

	const name = repository.name || "(no name)";
	console.info(`Name: ${name}`);
	console.info(`URL: ${url}`);
	console.info(`Content API: ${syncState?.repository.api_access ?? "(unavailable)"}`);
});

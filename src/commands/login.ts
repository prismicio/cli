import { logIn } from "../auth";
import { env, getRegionHost, REGION_HOSTS } from "../env";
import { createCommand, type CommandConfig } from "../lib/command";

const config = {
	name: "prismic login",
	description: `
		Log in to Prismic. Prints a URL and a code to approve in a browser.

		The command waits until the login is approved, declined, or the code expires.
	`,
	agents: `
		Run this command in the background and give the user the URL it prints. If
		a timeout stops it before the user approves, run it again, and give the user
		the URL again if it changed. If the code expires, ask the user before you
		start a new login.
	`,
	options: {
		"no-browser": { type: "boolean", description: "Skip opening the browser automatically" },
		region: {
			type: "string",
			description: `Region to log in to: ${[...REGION_HOSTS.keys()].join(", ")} (default: the project's, then your login's)`,
		},
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	if (values.region !== undefined) env.PRISMIC_HOST = getRegionHost(values.region);
	await logIn({ browser: !values["no-browser"] });
});

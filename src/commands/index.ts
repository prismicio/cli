import { tools } from "../agent/tools";
import { createCommandRouter } from "../lib/command";
import login from "./login";
import logout from "./logout";
import toolCommand from "./tool";
import whoami from "./whoami";

export default createCommandRouter({
	name: "prismic",
	description: "Prismic CLI. Run `prismic setup` to integrate Prismic into a website.",
	commands: {
		...Object.fromEntries(
			tools.map((tool) => [
				tool.name,
				{ handler: toolCommand(tool.name), description: tool.description.split(". ")[0]! },
			]),
		),
		login: { handler: login, description: "Log in to Prismic" },
		logout: { handler: logout, description: "Log out of Prismic" },
		whoami: { handler: whoami, description: "Show the currently logged in user" },
	},
});

import { detectAgent } from "../lib/ai";
import { createCommandRouter } from "../lib/command";
import check from "./check";
import dev from "./dev";
import docs from "./docs";
import env from "./env";
import field from "./field";
import gen from "./gen";
import init from "./init";
import locale from "./locale";
import login from "./login";
import logout from "./logout";
import mcp from "./mcp";
import preview from "./preview";
import pull from "./pull";
import push from "./push";
import repo from "./repo";
import slice from "./slice";
import status from "./status";
import sync from "./sync";
import taskId from "./task-id";
import token from "./token";
import type_ from "./type";
import webhook from "./webhook";
import whoami from "./whoami";

const isAgent = detectAgent() !== undefined;

export default createCommandRouter({
	name: "prismic",
	description: "Prismic CLI for managing repositories and configurations.",
	sections: {
		DOCUMENTATION: `
			Run \`prismic docs list\` to browse available documentation topics.
			Run \`prismic docs view <path>\` to read a topic.
		`,
		...(isAgent && {
			MODELING: `
			Pages are page types, built from slices and fields. Content that is
			not a page is a custom type, such as an author or a navigation menu.
			A page references a custom type with a content relationship field,
			instead of repeating its content.
			Run \`prismic type list\` to see what a project has, and
			\`prismic docs view content-modeling\` for details.
		`,
			ROUTES: `
			Page URLs are routes in prismic.config.json, for example:
			  { "type": "blog_post", "path": "/blog/:uid" }
			prismic.config.json is project configuration, not a model file, so edit
			it directly. There is no route command.
			Run \`prismic docs view routes\` for path keywords and route properties.
		`,
			PREVIEWS: `
			Writers use previews to see draft content before it is published.
			Previews need two settings. After a deploy, set both:
			  prismic preview add https://example.com/api/preview
			  prismic preview set-simulator https://example.com
			A repository can hold multiple preview URLs but only one simulator URL,
			which the Page Builder loads live slice previews from.
			Run \`prismic docs view previews\` for details.
		`,
			CHECK: `
			When a website integration is done, run \`prismic check <site URL>\`
			against the running site. Fix every FAIL and run it again.
		`,
		}),
	},
	commands: {
		init: {
			handler: init,
			description: "Initialize a Prismic project",
		},
		check: {
			handler: check,
			description: "Check a running site's Prismic integration",
		},
		docs: {
			handler: docs,
			description: "Browse Prismic documentation",
		},
		gen: {
			handler: gen,
			description: "Generate files from local models",
		},
		pull: {
			handler: pull,
			description: "Pull types and slices from Prismic",
		},
		push: {
			handler: push,
			description: "Push types and slices to Prismic",
		},
		sync: {
			handler: sync,
			description: "Sync types and slices from Prismic",
		},
		dev: {
			handler: dev,
			description: "Edit local models visually in the Type Builder",
			hidden: true,
		},
		status: {
			handler: status,
			description: "Show local vs remote model differences",
		},
		env: {
			handler: env,
			description: "Manage the active environment",
		},
		locale: {
			handler: locale,
			description: "Manage locales",
		},
		repo: {
			handler: repo,
			description: "Manage repositories",
		},
		type: {
			handler: type_,
			description: "Manage content types",
		},
		field: {
			handler: field,
			description: "Manage fields",
		},
		slice: {
			handler: slice,
			description: "Manage slices",
		},
		preview: {
			handler: preview,
			description: "Manage preview and simulator URLs",
		},
		token: {
			handler: token,
			description: "Manage API tokens",
		},
		webhook: {
			handler: webhook,
			description: "Manage webhooks",
		},
		login: {
			handler: login,
			description: "Log in to Prismic",
		},
		logout: {
			handler: logout,
			description: "Log out of Prismic",
		},
		whoami: {
			handler: whoami,
			description: "Show the currently logged in user",
		},
		mcp: {
			handler: mcp,
			description: "Use Prismic MCP tools without configuring the MCP server",
			hidden: !isAgent,
		},
		"task-id": {
			handler: taskId,
			description: "Print a task ID for --task-id",
			hidden: !isAgent,
		},
	},
});

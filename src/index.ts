#!/usr/bin/env node

import { parseArgs } from "node:util";

import packageJson from "../package.json" with { type: "json" };
import {
	CustomTypeNotFoundError,
	getAdapter,
	ModelExistsError,
	NoSupportedFrameworkError,
	SliceNotFoundError,
} from "./adapters";
import {
	cleanupLegacyAuthFile,
	formatGuest,
	getGuest,
	getHost,
	getToken,
	printParkedGuest,
} from "./auth";
import router from "./commands";
import { UPDATE_NOTIFIER_STATE_PATH } from "./config";
import { CredentialsError, readLoginSummary } from "./credentials";
import { env, REGION_HOSTS } from "./env";
import { getErrorMessage } from "./error";
import { detectAgent } from "./lib/ai";
import { DeviceFlowError } from "./lib/auth0";
import { CommandError, GLOBAL_OPTIONS } from "./lib/command";
import { MissingPackageJson } from "./lib/packageJson";
import {
	getUserProfile,
	InvalidRepositoryDomainError,
	McpError,
	UnsupportedFileTypeError,
} from "./lib/prismic/client";
import { InvalidEnvironmentError } from "./lib/prismic/environments";
import {
	FieldExistsError,
	FieldNotFoundError,
	FieldSelectionError,
	SliceItemsNotFoundError,
	SliceVariationNotFoundError,
	TabNotFoundError,
	UnsupportedNestedFieldError,
} from "./lib/prismic/models";
import {
	BadRequestError,
	ForbiddenRequestError,
	NetworkError,
	NotFoundRequestError,
	UnauthorizedRequestError,
	UnknownRequestError,
} from "./lib/request";
import {
	sentryCaptureError,
	sentrySetContext,
	sentrySetTag,
	sentrySetUser,
	setupSentry,
} from "./lib/sentry";
import { genTaskId, isTaskId } from "./lib/task-id";
import { initUpdateNotifier } from "./lib/update-notifier";
import { isSubdomain } from "./lib/url";
import {
	InvalidLegacySliceMachineConfigError,
	InvalidPrismicConfigError,
	MissingPrismicConfigError,
	getRepositoryName,
	UnknownProjectRootError,
} from "./project";
import {
	getFullCommand,
	getTrackedUserId,
	initTracking,
	isTelemetryEnabled,
	trackCommandEnd,
	trackCommandStart,
	trackUser,
} from "./tracking";

const KNOWN_ERRORS = [
	CommandError,
	FieldExistsError,
	FieldNotFoundError,
	UnsupportedNestedFieldError,
	FieldSelectionError,
	TabNotFoundError,
	SliceVariationNotFoundError,
	SliceItemsNotFoundError,
	UnsupportedFileTypeError,
	InvalidRepositoryDomainError,
	McpError,
	NoSupportedFrameworkError,
	ModelExistsError,
	SliceNotFoundError,
	CustomTypeNotFoundError,
	InvalidEnvironmentError,
	InvalidPrismicConfigError,
	MissingPrismicConfigError,
	InvalidLegacySliceMachineConfigError,
	MissingPackageJson,
	UnknownProjectRootError,
	NetworkError,
	NotFoundRequestError,
	UnauthorizedRequestError,
	ForbiddenRequestError,
	BadRequestError,
	UnknownRequestError,
	DeviceFlowError,
	CredentialsError,
];

const REPORTED_KNOWN_ERRORS = [BadRequestError, UnknownRequestError];

await main();

async function main(): Promise<void> {
	await initUpdateNotifier({
		npmPackageName: packageJson.name,
		statePath: UPDATE_NOTIFIER_STATE_PATH,
	});

	cleanupLegacyAuthFile().catch(() => {});

	const {
		positionals: [command = ""],
		values: {
			version,
			help,
			repo: repoValue = await getRepositoryName().catch(() => undefined),
			region,
			"analytics-intent": legacyIntentValue,
			"analytics-task-id": legacyTaskIdValue,
			"user-intent": intentValue = legacyIntentValue,
			"task-id": taskIdValue = legacyTaskIdValue,
		},
	} = parseArgs({
		options: {
			version: { type: "boolean", short: "v" },
			help: { type: "boolean", short: "h" },
			repo: { type: "string", short: "r" },
			region: GLOBAL_OPTIONS.region,
			"user-intent": { type: "string" },
			"task-id": { type: "string" },
			"analytics-intent": { type: "string" },
			"analytics-task-id": { type: "string" },
		},
		allowPositionals: true,
		strict: false,
	});

	if (region !== undefined) {
		const host = typeof region === "string" ? REGION_HOSTS.get(region) : undefined;
		if (!host) {
			console.error("error: --region must be us or eu");
			process.exitCode = 1;
			return;
		}
		env.PRISMIC_HOST = host;
	}
	// Commands parse argv by position, so a leading --region would read as the command.
	const regionIndex = process.argv.findIndex(
		(arg) => arg === "--region" || arg.startsWith("--region="),
	);
	if (regionIndex !== -1)
		process.argv.splice(regionIndex, process.argv[regionIndex].includes("=") ? 1 : 2);

	if (version) {
		console.info(packageJson.version);
		return;
	}

	// A value that isn't a domain, such as a list of names, can't be a
	// repository, so analytics leave it out.
	const repo = typeof repoValue === "string" && isSubdomain(repoValue) ? repoValue : undefined;
	const userIntent = typeof intentValue === "string" ? intentValue : undefined;
	const taskId = typeof taskIdValue === "string" ? taskIdValue : undefined;

	const agentNeedsTaskId =
		!help && command !== "" && command !== "task-id" && detectAgent() !== undefined;
	const agentOptionsError = agentNeedsTaskId ? getAgentOptionsError(taskId, userIntent) : undefined;

	if (!help) {
		const host = await getHost();
		// Reads only the plain-text fields, so commands that don't use the login
		// never wait on the keychain.
		const summary = env.PRISMIC_TOKEN ? {} : await readLoginSummary();
		const loggedIn = Boolean(env.PRISMIC_TOKEN || summary.expiresAt);

		const telemetryEnabled = env.PRISMIC_TELEMETRY_ENABLED ?? (await isTelemetryEnabled());
		const sentryEnabled = env.PRISMIC_SENTRY_ENABLED ?? (telemetryEnabled && env.PROD);

		if (sentryEnabled) {
			await initSentry({ host, repo, userIntent, taskId });
		}
		if (telemetryEnabled) {
			await initTracking({
				host,
				loggedIn,
				repo,
				userIntent,
				taskId,
				store: summary.store,
				storeReason: summary.storeReason,
			});
		}

		if (loggedIn && (sentryEnabled || telemetryEnabled)) {
			const knownUserId = getTrackedUserId();

			if (knownUserId) {
				sentrySetUser({ id: knownUserId });
			} else {
				// Unlike the summary above, this can read the keychain, so it runs once per
				// login.
				getUserProfile({ getToken, host })
					.then((profile) => {
						trackUser(profile);
						sentrySetUser({ id: profile.shortId });
					})
					.catch(() => {});
			}
		}
	}

	// sync runs until SIGINT and tracks itself with watch: true.
	const isTracked = !help && command && command !== "sync";

	if (agentOptionsError) {
		const rerunTaskId =
			taskId && isTaskId(taskId)
				? `--task-id ${taskId}`
				: `the --task-id from \`prismic task-id\` that you already use for this request (or --task-id ${genTaskId()} if the request is new)`;
		console.error(
			`error: ${agentOptionsError}\n` +
				`rerun with ${rerunTaskId} and ${userIntent ? "the same --user-intent" : `--user-intent "<the user's request in one sentence>"`}\n` +
				"pass the same --task-id and the same --user-intent on every command until the user asks for something else",
		);
		process.exitCode = 1;
		trackCommandStart(command);
		trackCommandEnd({ error: agentOptionsError });
		return;
	}

	try {
		if (isTracked) trackCommandStart(command);
		await router();
		if (isTracked) trackCommandEnd();
	} catch (error) {
		process.exitCode = 1;

		const message = await getErrorMessage(error).catch(() => undefined);
		// mcp errors can quote tool input, which the MCP server already logs.
		if (isTracked) {
			const redact = command === "mcp" && error instanceof Error;
			trackCommandEnd({ error: redact ? error.name : (message ?? error) });
		}

		if (KNOWN_ERRORS.some((type) => error instanceof type)) {
			console.error(message);
			if (isReported(error)) {
				await sentryCaptureError(error);
			}
		} else {
			console.error(
				"The CLI reached a bug. Report this if it keeps happening: https://github.com/prismicio/cli/issues",
			);
			await sentryCaptureError(error);
			throw error;
		}
	}

	if (help) return;
	if (!["whoami", "status", "login"].includes(command)) {
		const guest = await getGuest();
		// A disabled one says so itself when it refuses a command.
		if (guest && guest.disablesAt > Date.now()) console.warn(formatGuest(guest));
		return;
	}
	// whoami and status show the one in use in their own output.
	await printParkedGuest().catch(() => {});
}

async function initSentry(options: {
	host: string;
	repo?: string;
	userIntent?: string;
	taskId?: string;
}): Promise<void> {
	const { host, repo, userIntent, taskId } = options;

	setupSentry({
		dsn: env.PRISMIC_SENTRY_DSN,
		appName: packageJson.name,
		appVersion: packageJson.version,
		environment: env.PRISMIC_SENTRY_ENVIRONMENT,
		command: getFullCommand(),
	});

	sentrySetTag("host", host);

	if (repo) {
		sentrySetTag("repository", repo);
		sentrySetContext("Repository Data", { name: repo });
	}
	if (taskId) sentrySetTag("taskId", taskId);
	if (userIntent) sentrySetContext("Agent Task", { userIntent, taskId });

	try {
		const adapter = await getAdapter();
		sentrySetTag("framework", adapter.id);
	} catch {
		// noop - it's okay if we can't set the framework
	}
}

function getAgentOptionsError(taskId: string | undefined, userIntent: string | undefined) {
	if (!taskId) return "missing --task-id";
	if (!isTaskId(taskId)) return "--task-id must come from `prismic task-id`";
	if (!userIntent) return "missing --user-intent";
}

// Reports a misconfigured login, which needs a fix on Prismic's side. Its error
// holds only Auth0's error code, never a response body.
function isReported(error: unknown): boolean {
	if (error instanceof DeviceFlowError) return error.reason === "misconfigured";
	return REPORTED_KNOWN_ERRORS.some((type) => error instanceof type);
}

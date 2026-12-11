import { realpath, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { DynamicCustomTypeModel } from "@prismicio/types-internal";
import * as z from "zod/mini";

import { findUpward, readJsonFile } from "./lib/file";
import { stringify } from "./lib/json";
import { appendTrailingSlash } from "./lib/url";

const CONFIG_FILENAME = "prismic.config.json";
const PROJECT_ROOT_MARKERS = [
	"package.json",
	".git",
	"pyproject.toml",
	"requirements.txt",
	"manage.py",
	"composer.json",
	"Gemfile",
	"go.mod",
	"Cargo.toml",
	"deno.json",
];

const RouteSchema = z.object({
	type: z.string(),
	path: z.string(),
	uid: z.optional(z.string()),
	lang: z.optional(z.string()),
	resolvers: z.optional(z.record(z.string(), z.string())),
});
type Route = z.infer<typeof RouteSchema>;

const ConfigSchema = z.object({
	repositoryName: z.string(),
	documentAPIEndpoint: z.optional(z.url()),
	libraries: z.optional(z.array(z.string())),
	routes: z.optional(z.array(RouteSchema)),
});
export type Config = z.infer<typeof ConfigSchema>;

export async function createConfig(config: Config): Promise<URL> {
	const suggestedConfigPath = await findSuggestedConfigPath();
	await writeFile(suggestedConfigPath, stringify(config));
	return suggestedConfigPath;
}

export async function readConfig(): Promise<Config> {
	const configPath = await findConfigPath();
	try {
		return await readJsonFile(configPath, { schema: ConfigSchema });
	} catch {
		throw new InvalidPrismicConfigError();
	}
}

export class InvalidPrismicConfigError extends Error {
	name = "InvalidPrismicConfigError";
	message = `${CONFIG_FILENAME} is invalid. Run \`prismic init\` to re-create a config.`;
}

export async function updateConfig(updates: Partial<Config>): Promise<Config> {
	const configPath = await findConfigPath();
	const config = await readConfig();
	const updatedConfig = { ...config, ...updates };
	await writeFile(configPath, stringify(updatedConfig));
	return updatedConfig;
}

async function findConfigPath(): Promise<URL> {
	const configPath = await findUpward(CONFIG_FILENAME);
	if (!configPath) throw new MissingPrismicConfigError();
	return configPath;
}

export class MissingPrismicConfigError extends Error {
	name = "MissingPrismicConfigError";
	message = `Could not find a ${CONFIG_FILENAME} file. Run \`prismic init --repo <repository>\` to create it instead of writing it by hand: init also prints the code changes that integrate Prismic into the website.`;
}

// The nearest folder with a project marker of any language is the project
// root, so a monorepo package with a package.json beats the repository root.
async function findSuggestedConfigPath(): Promise<URL> {
	const markers = await Promise.all(PROJECT_ROOT_MARKERS.map((marker) => findUpward(marker)));
	const nearest = markers
		.filter((marker) => marker !== undefined)
		.map((marker) => new URL(".", marker))
		.sort((a, b) => b.href.length - a.href.length)[0];
	return new URL(CONFIG_FILENAME, nearest ?? appendTrailingSlash(pathToFileURL(process.cwd())));
}

export async function addRoute(pageType: DynamicCustomTypeModel): Promise<void> {
	const { routes = [] } = await readConfig();
	const hasRoute = routes.some((r) => r.type === pageType.id);
	if (hasRoute) return;
	const path = buildRoutePath(pageType);
	const newRoute: Route = { type: pageType.id, path };
	const newRoutes = [...routes, newRoute].sort((a, b) => a.type.localeCompare(b.type));
	await updateConfig({ routes: newRoutes });
}

export async function removeRoute(id: string): Promise<void> {
	const { routes = [] } = await readConfig();
	const newRoutes = routes.filter((r) => r.type !== id);
	if (routes.length === newRoutes.length) return;
	await updateConfig({ routes: newRoutes });
}

// A route with a uid serves one document, not every page of the type. Optional or repeated
// params (`:lang?`, `:path*`) have no folder name that works in every framework.
export function findPageRoute(routes: Route[], typeId: string): Route | undefined {
	return routes.find((route) => route.type === typeId && !route.uid && !/[?*+]/.test(route.path));
}

export function buildRoutePath(pageType: DynamicCustomTypeModel): string {
	const { id, repeatable } = pageType;
	const namespace = id.replaceAll("_", "-").toLowerCase();
	if (repeatable) {
		if (id === "page") return "/:uid";
		return `/${namespace}/:uid`;
	} else {
		if (id === "homepage") return "/";
		return `/${namespace}`;
	}
}

const LEGACY_SLICE_MACHINE_CONFIG_FILENAME = "slicemachine.config.json";

const LegacySliceMachineConfigSchema = z.object({
	repositoryName: z.string(),
	libraries: z.optional(z.array(z.string())),
});
type LegacySliceMachineConfig = z.infer<typeof LegacySliceMachineConfigSchema>;

export async function readLegacySliceMachineConfig(): Promise<LegacySliceMachineConfig> {
	const configPath = await findLegacySliceMachineConfigPath();
	try {
		return await readJsonFile(configPath, { schema: LegacySliceMachineConfigSchema });
	} catch {
		throw new InvalidLegacySliceMachineConfigError();
	}
}

export class InvalidLegacySliceMachineConfigError extends Error {
	name = "InvalidLegacySliceMachineConfigError";
	message = `${LEGACY_SLICE_MACHINE_CONFIG_FILENAME} is invalid.`;
}

export async function deleteLegacySliceMachineConfig(): Promise<void> {
	const configPath = await findLegacySliceMachineConfigPath();
	await rm(configPath);
}

async function findLegacySliceMachineConfigPath(): Promise<URL> {
	const configPath = await findUpward(LEGACY_SLICE_MACHINE_CONFIG_FILENAME, {
		stop: PROJECT_ROOT_MARKERS,
	});
	if (!configPath) throw new MissingLegacySliceMachineConfigError();
	return configPath;
}

class MissingLegacySliceMachineConfigError extends Error {
	name = "MissingLegacySliceMachineConfigError";
	message = `Could not find a ${LEGACY_SLICE_MACHINE_CONFIG_FILENAME} file.`;
}

export const COMMIT_MODELS_NOTICE =
	"`.prismic/` and `prismic.config.json` are project files. Commit them with the code.";

export async function findProjectRoot(): Promise<URL> {
	let configPath;
	try {
		configPath = await findConfigPath();
	} catch (error) {
		if (error instanceof MissingPrismicConfigError) {
			configPath = await findSuggestedConfigPath();
		} else {
			throw error;
		}
	}
	const projectRoot = new URL(".", configPath);
	return appendTrailingSlash(pathToFileURL(await realpath(fileURLToPath(projectRoot))));
}

export async function getRepositoryName(): Promise<string> {
	try {
		const config = await readConfig();
		return config.repositoryName;
	} catch (error) {
		if (error instanceof MissingPrismicConfigError) {
			try {
				const legacySliceMachineConfig = await readLegacySliceMachineConfig();
				return legacySliceMachineConfig.repositoryName;
			} catch {}
		}
		throw error;
	}
}

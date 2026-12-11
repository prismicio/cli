import { rm } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { DynamicCustomTypeModel, SharedSliceModel } from "@prismicio/types-internal";
import { generateTypes } from "prismic-ts-codegen";
import { glob } from "tinyglobby";

import { addInstruction } from "../instructions";
import { CommandError } from "../lib/command";
import { exists, readEnvFile, readJsonFile, writeFileRecursive } from "../lib/file";
import { stringify } from "../lib/json";
import { readPackageJson } from "../lib/packageJson";
import {
	canonicalizeCustomType,
	canonicalizeSlice,
	getLegacySlices,
	type Models,
	type ModelsDiff,
} from "../lib/prismic/models";
import { relativePathname } from "../lib/url";
import {
	addRoute,
	buildRoutePath,
	findPageRoute,
	findProjectRoot,
	getRepositoryName,
	readConfig,
	removeRoute,
} from "../project";
import {
	pageReference,
	type ReferenceContext,
	referenceContext,
	setupReference,
	sliceCreatedReference,
	sliceDeletedReference,
	sliceUpdatedReference,
	typeDeletedReference,
	typesReference,
	typeUpdatedReference,
} from "./reference";

type ModelMeta<T> = { model: T; modelPath: URL; library: URL };

export const FRAMEWORKS = ["next", "nuxt", "sveltekit"];

export async function getAdapter(): Promise<Adapter> {
	return new Adapter(await detectFramework(), await detectCodeFramework());
}

// The framework the project's code uses, if it has a Prismic guide. Unlike
// `detectFramework()`, it has no default: other stacks get framework-neutral pointers.
async function detectCodeFramework(): Promise<string | undefined> {
	try {
		const { dependencies, devDependencies } = await readPackageJson();
		const allDependencies = { ...dependencies, ...devDependencies };
		if ("next" in allDependencies) return "next";
		if ("nuxt" in allDependencies) return "nuxt";
		if ("@sveltejs/kit" in allDependencies) return "sveltekit";
	} catch {}
	return undefined;
}

// The repository records a framework so the Page Builder can show matching
// snippets. It does not change what the CLI does.
async function detectFramework(): Promise<string> {
	try {
		const { dependencies, devDependencies, peerDependencies } = await readPackageJson();
		const allDependencies = { ...dependencies, ...devDependencies, ...peerDependencies };
		if ("nuxt" in allDependencies) return "nuxt";
		if ("@sveltejs/kit" in allDependencies) return "sveltekit";
	} catch {}
	return "next";
}

export class NoSupportedFrameworkError extends Error {
	name = "NoSupportedFrameworkError";
	message =
		"No supported framework found. Run this command in a Next.js, Nuxt, or SvelteKit project.";
}

export class ModelExistsError extends Error {
	name = "ModelExistsError";
}

export class SliceNotFoundError extends Error {
	name = "SliceNotFoundError";

	constructor(id: string) {
		super(`Slice "${id}" does not exist. Run \`prismic slice list\` to see available IDs.`);
	}
}

export class CustomTypeNotFoundError extends Error {
	name = "CustomTypeNotFoundError";

	constructor(id: string) {
		super(`Type "${id}" does not exist. Run \`prismic type list\` to see available IDs.`);
	}
}

async function assertModelMissing(
	kind: string,
	id: string,
	path: URL,
	models: ModelMeta<{ id: string }>[],
): Promise<void> {
	if (!models.some((m) => m.model.id === id) && !(await exists(path))) return;
	throw new ModelExistsError(
		`A ${kind} already exists at ${relativePathname(await findProjectRoot(), path)} (id: ${id}).`,
	);
}

export async function getActiveRepositoryName(): Promise<string> {
	const adapter = await getAdapter();
	return (await adapter.getEnvironment()) ?? (await getRepositoryName());
}

export class Adapter {
	readonly reference: ReferenceContext;

	constructor(
		readonly id: string,
		codeFramework?: string,
	) {
		this.reference = referenceContext(codeFramework);
	}

	readonly environmentEnvVarName = "PRISMIC_ENVIRONMENT";

	readonly localPreviewConfig = {
		name: "Development",
		websiteURL: "http://localhost:3000",
		resolverPath: "/api/preview",
	};

	get localPreviewUrl(): string {
		return new URL(this.localPreviewConfig.resolverPath, this.localPreviewConfig.websiteURL).href;
	}

	get localSimulatorUrl(): string {
		return new URL("slice-simulator", this.localPreviewConfig.websiteURL).href;
	}

	addSetupInstructions(): void {
		addInstruction("setup", setupReference(this.reference));
	}

	async getSliceLibraries(): Promise<URL[]> {
		return [new URL(".prismic/slices/", await findProjectRoot())];
	}

	async getSlices(): Promise<ModelMeta<SharedSliceModel>[]> {
		return readModels(await this.getSliceLibraries());
	}

	async getSlice(id: string): Promise<ModelMeta<SharedSliceModel>> {
		const slice = (await this.getSlices()).find((s) => s.model.id === id);
		if (slice) return slice;
		const customTypes = (await this.getCustomTypes()).map((customType) => customType.model);
		const legacySlice = getLegacySlices(customTypes).find((s) => s.id === id);
		if (legacySlice) {
			const { customTypeId, sliceZoneId } = legacySlice;
			const zoneOption = sliceZoneId === "body" ? "" : ` --slice-zone ${sliceZoneId}`;
			throw new CommandError(
				`"${id}" is a legacy slice in "${customTypeId}". Upgrade it first: \`prismic slice upgrade-legacy ${id} --from ${customTypeId}${zoneOption}\`.`,
			);
		}
		throw new SliceNotFoundError(id);
	}

	async createSlice(model: SharedSliceModel): Promise<void> {
		const [library] = await this.getSliceLibraries();
		const path = new URL(`${model.id}.json`, library);
		await assertModelMissing("slice", model.id, path, await this.getSlices());
		await writeFileRecursive(path, stringify(canonicalizeSlice(model)));
		addInstruction(`slice:${model.id}`, sliceCreatedReference(model, this.reference));
	}

	async updateSlice(model: SharedSliceModel): Promise<void> {
		const slice = await this.getSlice(model.id);
		await writeFileRecursive(slice.modelPath, stringify(canonicalizeSlice(model)));
		const reference = sliceUpdatedReference(slice.model, model, this.reference);
		if (reference) addInstruction(`slice-update:${model.id}`, reference);
	}

	async deleteSlice(id: string): Promise<void> {
		const slice = await this.getSlice(id);
		await rm(slice.modelPath);
		addInstruction(`slice:${id}`, sliceDeletedReference(slice.model));
	}

	async getCustomTypeLibraries(): Promise<URL[]> {
		return [new URL(".prismic/types/", await findProjectRoot())];
	}

	async getCustomTypes(): Promise<ModelMeta<DynamicCustomTypeModel>[]> {
		return readModels(await this.getCustomTypeLibraries());
	}

	async getCustomType(id: string): Promise<ModelMeta<DynamicCustomTypeModel>> {
		const customType = (await this.getCustomTypes()).find((s) => s.model.id === id);
		if (!customType) throw new CustomTypeNotFoundError(id);
		return customType;
	}

	async createCustomType(model: DynamicCustomTypeModel): Promise<string[]> {
		const [library] = await this.getCustomTypeLibraries();
		const path = new URL(`${model.id}.json`, library);
		await assertModelMissing("type", model.id, path, await this.getCustomTypes());
		await writeFileRecursive(path, stringify(canonicalizeCustomType(model)));
		if (model.format !== "page") return [];
		await addRoute(model);
		await this.addPageInstructions(model);
		return [];
	}

	async addPageInstructions(model: DynamicCustomTypeModel): Promise<string | undefined> {
		const { routes = [] } = await readConfig();
		const route = findPageRoute(routes, model.id)?.path ?? buildRoutePath(model);
		const unused = !findPageRoute(routes, model.id) && routes.find((r) => r.type === model.id);
		addInstruction(`type:${model.id}`, pageReference(model, route, this.reference));
		if (unused) {
			return `The route ${unused.path} has optional or repeated params, so the reference uses the default path ${route}. Move it to match the route.`;
		}
	}

	async updateCustomType(model: DynamicCustomTypeModel): Promise<void> {
		const customType = await this.getCustomType(model.id);
		await writeFileRecursive(customType.modelPath, stringify(canonicalizeCustomType(model)));
		if (model.format === "page") await addRoute(model);
		else if (customType.model.format === "page") await removeRoute(model.id);
		const reference = typeUpdatedReference(customType.model, model, this.reference);
		if (reference) addInstruction(`type-update:${model.id}`, reference);
	}

	async deleteCustomType(id: string): Promise<void> {
		const customType = await this.getCustomType(id);
		await rm(customType.modelPath);
		await removeRoute(id);
		addInstruction(`type:${id}`, typeDeletedReference(customType.model));
	}

	async getModels(): Promise<Models> {
		const [customTypes, slices] = await Promise.all([this.getCustomTypes(), this.getSlices()]);
		return {
			customTypes: customTypes.map((customType) => customType.model),
			slices: slices.map((slice) => slice.model),
		};
	}

	async writeModels(diff: ModelsDiff): Promise<string[]> {
		for (const model of diff.slices.update) await this.updateSlice(model);
		for (const model of diff.slices.delete) await this.deleteSlice(model.id);
		for (const model of diff.slices.insert) await this.createSlice(model);
		for (const model of diff.customTypes.update) await this.updateCustomType(model);
		for (const model of diff.customTypes.delete) await this.deleteCustomType(model.id);
		const notices: string[] = [];
		for (const model of diff.customTypes.insert) {
			notices.push(...(await this.createCustomType(model)));
		}
		return notices;
	}

	async getTypes(): Promise<string> {
		return modelTypes(await this.getModels());
	}

	// Called after every model change. Queues the types update for the agent.
	async generateTypes(): Promise<void> {
		const root = await findProjectRoot();
		const usesTypeScript =
			(await exists(new URL("tsconfig.json", root))) ||
			(
				await glob("**/*.{ts,tsx,mts,cts}", {
					cwd: fileURLToPath(root),
					ignore: ["**/node_modules/**", "**/.*/**"],
				})
			).length > 0;
		if (usesTypeScript) addInstruction("types", typesReference());
	}

	async getEnvironment(): Promise<string | undefined> {
		const root = await findProjectRoot();
		for (const file of [".env.local", ".env"]) {
			const path = new URL(file, root);
			if (!(await exists(path))) continue;
			const vars = await readEnvFile(path);
			const key = Object.keys(vars).find((name) => name.endsWith(this.environmentEnvVarName));
			if (key && vars[key]) return vars[key];
		}
		return undefined;
	}
}

/** The TypeScript types of a repository's models, for `prismicio-types.d.ts`. */
export function modelTypes({ customTypes, slices }: Models): string {
	return generateTypes({
		customTypeModels: customTypes.map((model) => ({ ...model, label: model.label ?? null })),
		sharedSliceModels: slices,
		clientIntegration: {
			includeContentNamespace: true,
			includeCreateClientInterface: true,
		},
		cache: true,
		typesProvider: "@prismicio/client",
	});
}

async function readModels<T extends { id: string }>(libraries: URL[]): Promise<ModelMeta<T>[]> {
	const models: ModelMeta<T>[] = [];
	for (const library of libraries) {
		const paths = await glob("*.json", { absolute: true, cwd: library });
		const libraryModels = await Promise.all(
			paths.map(async (path) => {
				const modelPath = pathToFileURL(path);
				const model = await readJsonFile<T>(modelPath).catch((error) => {
					if (error instanceof SyntaxError) throw new CommandError(error.message, { cause: error });
					throw error;
				});
				if (typeof (model as { id?: unknown } | null)?.id !== "string") {
					throw new CommandError(
						`${relative(process.cwd(), path)}: This file is not a valid model.`,
					);
				}
				return { library, modelPath, model };
			}),
		);
		models.push(...libraryModels);
	}
	return models.sort((a, b) => a.model.id.toLowerCase().localeCompare(b.model.id.toLowerCase()));
}

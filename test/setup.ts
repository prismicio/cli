import { readFile } from "node:fs/promises";

import type { DynamicCustomTypeModel, SharedSliceModel } from "@prismicio/types-internal";
import { expect } from "vitest";

declare module "vitest" {
	interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
		toContainCustomType(customType: DynamicCustomTypeModel): Promise<void>;
		toContainSlice(slice: SharedSliceModel): Promise<void>;
		toHaveRoute(route: { type: string; path?: string }): Promise<void>;
		toHaveFile(path: string | URL, args?: { contains?: string }): Promise<void>;
	}
}

expect.extend({
	async toContainCustomType(project, customType) {
		const modelPath = new URL(`.prismic/types/${customType.id}.json`, project);
		const model = await readFile(modelPath, "utf8").then(
			(text) => JSON.parse(text) as DynamicCustomTypeModel,
			() => undefined,
		);
		return {
			pass: model?.id === customType.id,
			message: () =>
				model?.id === customType.id
					? `expected project not to contain type "${customType.id}", but it exists`
					: `type model file (${modelPath.href}) ${model ? "has the wrong ID" : "does not exist"}`,
		};
	},

	async toContainSlice(project, slice) {
		const modelPath = new URL(`.prismic/slices/${slice.id}.json`, project);
		const model = await readFile(modelPath, "utf8").then(
			(text) => JSON.parse(text) as SharedSliceModel,
			() => undefined,
		);
		return {
			pass: model?.id === slice.id,
			message: () =>
				model?.id === slice.id
					? `expected project not to contain slice "${slice.id}", but it exists`
					: `slice model file (${modelPath.href}) ${model ? "has the wrong ID" : "does not exist"}`,
		};
	},

	async toHaveFile(project, path, args = {}) {
		const { contains } = args;

		const problems: string[] = [];

		const filePath = new URL(path, project);
		try {
			const contents = await readFile(filePath, "utf-8");
			if (contains && !contents.includes(contains)) {
				problems.push(`file (${filePath.href}) does not contain "${contains}"`);
			}
		} catch {
			problems.push(`file (${filePath.href}) does not exist`);
		}

		return {
			pass: problems.length === 0,
			message: () =>
				problems.length > 0
					? problems.join("\n")
					: `expected project not to have file at "${path}", but it exists`,
		};
	},

	async toHaveRoute(project, route) {
		const problems: string[] = [];

		const configPath = new URL("prismic.config.json", project);
		try {
			const config: { routes?: { type: string; path: string }[] } = JSON.parse(
				await readFile(configPath, "utf-8"),
			);
			const hasRoute = config.routes?.find((r) => {
				if (r.type !== route.type) return false;
				if (route.path) return r.path === route.path;
				return true;
			});
			if (!hasRoute) {
				problems.push(`config file (${configPath.href}) does not contain route`);
			}
		} catch {
			problems.push(`config file (${configPath.href}) does not exist`);
		}

		return {
			pass: problems.length === 0,
			message: () =>
				problems.length > 0
					? problems.join("\n")
					: `expected project not to contain route, but it exists`,
		};
	},
});

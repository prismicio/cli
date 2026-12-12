import type {
	DynamicCustomTypeModel,
	DynamicSlicesModel,
	DynamicWidgetModel,
	SharedSliceModel,
} from "@prismicio/types-internal";

import { type CustomTypesConfig, getCustomTypes, getSlices } from "./client";

export type Models = { customTypes: DynamicCustomTypeModel[]; slices: SharedSliceModel[] };

export async function getRemoteModels(config: CustomTypesConfig): Promise<Models> {
	const [customTypes, slices] = await Promise.all([getCustomTypes(config), getSlices(config)]);
	return { customTypes, slices };
}

export function canonicalizeCustomType(model: DynamicCustomTypeModel): DynamicCustomTypeModel {
	return {
		...sortKeys(model),
		json: Object.fromEntries(
			Object.entries(model.json).map(([tab, fields]) => [tab, canonicalizeFields(fields)]),
		),
	};
}

export function canonicalizeSlice(model: SharedSliceModel): SharedSliceModel {
	return {
		...sortKeys(model),
		variations: model.variations.map((variation) => {
			const sorted = sortKeys(variation);
			if (variation.primary) sorted.primary = canonicalizeFields(variation.primary);
			if (variation.items) sorted.items = canonicalizeFields(variation.items);
			return sorted;
		}),
	};
}

function canonicalizeFields<F extends DynamicWidgetModel>(
	fields: Record<string, F>,
): Record<string, F> {
	return Object.fromEntries(
		Object.entries(fields).map(([id, field]) => {
			const sorted = sortKeys(field);
			if (
				field.type === "Group" &&
				field.config?.fields &&
				sorted.type === "Group" &&
				sorted.config?.fields
			) {
				sorted.config.fields = canonicalizeFields(field.config.fields);
			}
			if (
				field.type === "Slices" &&
				field.config?.choices &&
				sorted.type === "Slices" &&
				sorted.config?.choices
			) {
				sorted.config.choices = canonicalizeChoices(field.config.choices);
			}
			return [id, sorted];
		}),
	);
}

type Choices = NonNullable<NonNullable<DynamicSlicesModel["config"]>["choices"]>;

// Entry order of a slice zone's choices is its slice order, and legacy slices
// hold field maps of their own.
function canonicalizeChoices(choices: Choices): Choices {
	return Object.fromEntries(
		Object.entries(choices).map(([id, choice]) => {
			const sorted = sortKeys(choice);
			if (choice.type === "Slice" && sorted.type === "Slice") {
				if (choice["non-repeat"]) sorted["non-repeat"] = canonicalizeFields(choice["non-repeat"]);
				if (choice.repeat) sorted.repeat = canonicalizeFields(choice.repeat);
			}
			return [id, sorted];
		}),
	);
}

function sortKeys<T>(object: T): T {
	if (Array.isArray(object)) return object.map(sortKeys) as T;
	if (object === null || typeof object !== "object") return object;
	return Object.fromEntries(
		Object.entries(object)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, value]) => [key, sortKeys(value)]),
	) as T;
}

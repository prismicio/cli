/* oxlint-disable typescript/no-explicit-any -- tool input and models are untyped JSON */
// JSON Schema (2020-12) of a repository's documents and slices, as the Content API returns them.
// Language-neutral: typed stacks generate types from it with their own tools.
import type { DynamicCustomTypeModel, SharedSliceModel } from "@prismicio/types-internal";

type Field = { type: string; config?: Record<string, any> };
type Schema = Record<string, unknown>;

const nullable = (type: string): Schema => ({ type: [type, "null"] });
const ref = (name: string): Schema => ({ $ref: `#/$defs/${name}` });
const object = (properties: Record<string, Schema>): Schema => ({
	type: "object",
	properties,
	required: Object.keys(properties),
});
const pascal = (id: string) => id.replace(/(^|[_-])(\w)/g, (_, __, c: string) => c.toUpperCase());

function field({ type, config = {} }: Field): Schema {
	switch (type) {
		case "StructuredText":
			return ref("RichText");
		case "Image":
			return ref("Image");
		case "Link":
			return ref("Link");
		case "Boolean":
			return { type: "boolean" };
		case "Number":
			return nullable("number");
		case "Select":
			return { enum: [...(config.options ?? []), null] };
		case "GeoPoint":
			return {
				anyOf: [
					object({ latitude: { type: "number" }, longitude: { type: "number" } }),
					{ type: "object", maxProperties: 0 },
				],
			};
		case "Embed":
			return {
				type: "object",
				properties: { embed_url: { type: "string" }, html: nullable("string") },
			};
		case "Group":
			return { type: "array", items: fields(config.fields ?? {}) };
		case "Slices":
			return {
				type: "array",
				items: { anyOf: Object.keys(config.choices ?? {}).map((id) => ref(`${pascal(id)}Slice`)) },
			};
		case "Table":
		case "IntegrationFields":
			return {};
		default:
			return nullable("string"); // Text, Color, Date, Timestamp, UID
	}
}
const fields = (all: Record<string, Field>): Schema =>
	object(Object.fromEntries(Object.entries(all).map(([id, f]) => [id, field(f)])));

export function schema({
	customTypes,
	slices,
}: {
	customTypes: DynamicCustomTypeModel[];
	slices: SharedSliceModel[];
}): Schema {
	const documents = Object.fromEntries(
		customTypes.map((t) => {
			const all = Object.assign({}, ...Object.values(t.json)) as Record<string, Field>;
			const data = Object.fromEntries(Object.entries(all).filter(([, f]) => f.type !== "UID"));
			const uid = Object.values(all).some((f) => f.type === "UID");
			const envelope = {
				id: { type: "string" },
				uid: uid ? { type: "string" } : { type: "null" },
				type: { const: t.id },
				lang: { type: "string" },
				url: nullable("string"),
				tags: { type: "array", items: { type: "string" } },
				data: fields(data),
			};
			return [`${pascal(t.id)}Document`, object(envelope)];
		}),
	);
	const sliceDefs = Object.fromEntries(
		slices.map((s) => [
			`${pascal(s.id)}Slice`,
			{
				oneOf: s.variations.map((v) =>
					object({
						slice_type: { const: s.id },
						variation: { const: v.id },
						primary: fields((v.primary ?? {}) as never),
						items: { type: "array", items: fields((v.items ?? {}) as never) },
					}),
				),
			},
		]),
	);
	const span = object({
		start: { type: "integer" },
		end: { type: "integer" },
		type: { enum: ["strong", "em", "hyperlink", "label"] },
		data: {},
	});
	return {
		$schema: "https://json-schema.org/draft/2020-12/schema",
		description:
			"A Prismic document is one of `Document` (by `type`); a slice is one of its slice zone's types (by `slice_type`, then `variation`). Empty fields are null, [] or {}.",
		$defs: {
			Document: { oneOf: Object.keys(documents).map(ref) },
			...documents,
			...sliceDefs,
			RichText: {
				type: "array",
				items: {
					type: "object",
					properties: {
						type: { type: "string" },
						text: { type: "string" },
						spans: { type: "array", items: span },
						url: { type: "string" },
						alt: nullable("string"),
						dimensions: ref("Dimensions"),
						linkTo: ref("Link"),
						oembed: { type: "object" },
					},
					required: ["type"],
				},
			},
			Image: {
				type: "object",
				properties: {
					url: { type: "string" },
					alt: nullable("string"),
					copyright: nullable("string"),
					dimensions: ref("Dimensions"),
				},
			},
			Dimensions: object({ width: { type: "integer" }, height: { type: "integer" } }),
			Link: {
				type: "object",
				properties: {
					link_type: { enum: ["Any", "Document", "Web", "Media"] },
					url: { type: "string" },
					target: { type: "string" },
					text: { type: "string" },
					id: { type: "string" },
					type: { type: "string" },
					uid: { type: "string" },
					isBroken: { type: "boolean" },
				},
				required: ["link_type"],
			},
		},
		$ref: "#/$defs/Document",
	};
}

/** The schema as self-contained TypeScript types: one type per definition, no imports. */
export function typescript(root: Schema): string {
	const quote = (key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key));
	const ts = (s: any): string => {
		if (s.$ref) return s.$ref.split("/").pop();
		if ("const" in s) return JSON.stringify(s.const);
		if (s.enum) return s.enum.map((v: unknown) => JSON.stringify(v)).join(" | ");
		const union = s.oneOf ?? s.anyOf;
		if (union) return union.length ? union.map(ts).join(" | ") : "never";
		if (Array.isArray(s.type)) return s.type.map((type: string) => ts({ ...s, type })).join(" | ");
		if (s.type === "array") return `Array<${ts(s.items ?? {})}>`;
		if (s.type === "object") {
			if (s.maxProperties === 0) return "Record<string, never>";
			if (!s.properties) return "Record<string, unknown>";
			if (!Object.keys(s.properties).length) return "Record<string, never>";
			const required = new Set(s.required ?? []);
			const props = Object.entries(s.properties).map(
				([key, value]) => `${quote(key)}${required.has(key) ? "" : "?"}: ${ts(value)};`,
			);
			return `{ ${props.join(" ")} }`;
		}
		if (s.type === "integer") return "number";
		return s.type ?? "unknown";
	};
	const defs = Object.entries(root.$defs as Record<string, Schema>);
	return [
		`// Generated by Prismic from the repository's models. ${root.description}`,
		...defs.map(([name, def]) => `export type ${name} = ${ts(def)};`),
	].join("\n");
}

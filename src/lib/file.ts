import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

import * as z from "zod/mini";

export async function exists(path: URL): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}

export async function writeFileRecursive(
	path: URL,
	data: Parameters<typeof writeFile>[1],
): Promise<void> {
	const dirname = new URL(".", path);
	await mkdir(dirname, { recursive: true });
	await writeFile(path, data);
}

export async function readJsonFile<T = unknown>(
	path: URL,
	options: { schema?: z.ZodMiniType<T> } = {},
): Promise<T> {
	const { schema } = options;
	const file = await readFile(path, "utf8");
	let json: unknown;
	try {
		json = JSON.parse(file);
	} catch (cause) {
		const message = `${relative(process.cwd(), fileURLToPath(path))}: ${(cause as Error).message}`;
		throw new SyntaxError(message, { cause });
	}
	if (schema) return z.parse(schema, json);
	return json as T;
}

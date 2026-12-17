import { existsSync, watch } from "node:fs";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { isAbsolute, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { gunzipSync } from "node:zlib";

import * as z from "zod/mini";

import { appendTrailingSlash, getExtension } from "./url";

// Searches the current directory and its ancestors. The search ends without a
// result at a directory that contains `stop`.
export async function findUpward(
	name: string,
	config: { stop?: string } = {},
): Promise<URL | undefined> {
	const { stop } = config;

	let dir = appendTrailingSlash(pathToFileURL(process.cwd()));

	while (true) {
		const path = new URL(name, dir);
		if (await exists(path)) {
			return path;
		}

		if (stop && (await exists(new URL(stop, dir)))) {
			return;
		}

		const parent = new URL("..", dir);
		if (parent.href === dir.href) {
			return undefined;
		}

		dir = parent;
	}
}

export async function exists(path: URL): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}

export function watchFiles(
	paths: URL[],
	signal: AbortSignal,
): (timeoutMs: number) => Promise<void> {
	let change = Promise.withResolvers<void>();
	let debounce: NodeJS.Timeout | undefined;
	for (const path of paths) {
		if (!existsSync(path)) continue;
		watch(path, { recursive: true, signal }, () => {
			clearTimeout(debounce);
			debounce = setTimeout(() => change.resolve(), 100);
		}).on("error", () => {});
	}
	return async (timeoutMs) => {
		await Promise.race([change.promise, sleep(timeoutMs, undefined, { signal })]).catch(() => {});
		change = Promise.withResolvers<void>();
	};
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

const MIME_TYPES: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
};

export async function readURLFile(url: URL): Promise<Blob> {
	if (url.protocol === "http:" || url.protocol === "https:") {
		const response = await fetch(url);
		if (!response.ok) {
			throw new Error(
				`Failed to download file from "${url.toString()}" (HTTP ${response.status}).`,
			);
		}
		return await response.blob();
	}

	if (url.protocol === "file:") {
		const buffer = await readFile(url);
		const extension = getExtension(url);
		const type = extension
			? MIME_TYPES[extension] || "application/octet-stream"
			: "application/octet-stream";
		return new Blob([buffer], { type });
	}

	throw new Error(`Unsupported file protocol: ${url.protocol}`);
}

export async function readEnvFile(path: URL): Promise<Partial<Record<string, string>>> {
	const contents = await readFile(path, "utf8");
	return parseEnv(contents);
}

export async function setEnvFileVar(path: URL, key: string, value: string): Promise<void> {
	const hasFile = await exists(path);
	let contents = "";
	if (hasFile) contents = await readFile(path, "utf8");

	const pattern = new RegExp(`^${key}=.*$`, "mg");
	const line = `${key}=${value}`;
	const hasEnvironmentVar = pattern.test(contents);

	if (hasEnvironmentVar) {
		contents = contents.replace(pattern, line);
	} else {
		if (contents && !contents.endsWith("\n")) contents += "\n";
		contents += `${line}\n`;
	}

	await writeFile(path, contents);
}

export async function unsetEnvFileVar(path: URL, key: string): Promise<void> {
	const hasFile = await exists(path);
	if (!hasFile) return;

	let contents = await readFile(path, "utf8");

	const pattern = new RegExp(`^${key}=.*$\n?`, "mg");
	contents = contents.replace(pattern, "");

	await writeFile(path, contents);
}

// Extracts a `.tar.gz` archive into `dir`. Supports regular files and
// directories only. Files that already exist are kept, not overwritten.
export async function extractTarGzip(archive: ArrayBuffer, dir: URL): Promise<void> {
	const tar = gunzipSync(archive);

	// Reads the ustar entries: a 512-byte header, then the content padded to 512 bytes.
	const text = (offset: number, length: number) =>
		tar.toString("utf-8", offset, offset + length).replace(/\0.*$/s, "");
	for (let offset = 0; offset + 512 <= tar.length && tar[offset];) {
		const path = [text(offset + 345, 155), text(offset, 100)].filter(Boolean).join("/");
		const size = parseInt(text(offset + 124, 12), 8);
		const type = text(offset + 156, 1);
		const content = tar.subarray(offset + 512, offset + 512 + size);
		offset += 512 + Math.ceil(size / 512) * 512;

		if (isAbsolute(path) || path.split(/[/\\]/).includes("..")) {
			throw new Error(`Invalid file path: ${path}`);
		}
		if (type === "5") continue;
		if (type !== "0" && type !== "") {
			throw new Error(`Unsupported entry: ${path}`);
		}
		const file = new URL(path, dir);
		await mkdir(new URL(".", file), { recursive: true });
		await writeFile(file, content, { flag: "wx" }).catch((error) => {
			if (error.code !== "EEXIST") throw error;
		});
	}
}

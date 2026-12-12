import { z } from "zod/mini";

import { request } from "./request";

export async function getNpmPackageVersion(name: string): Promise<string> {
	const url = new URL(`${name}/latest`, "https://registry.npmjs.org/");
	const { version } = await request(url, {
		schema: z.object({ version: z.string() }),
	});
	return version;
}

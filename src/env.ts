import * as z from "zod/mini";

import { CommandError } from "./lib/command";

const DEFAULT_PRISMIC_SENTRY_DSN =
	"https://e1886b1775bd397cd1afc60bfd2ebfc8@o146123.ingest.us.sentry.io/4510445143588864";

export const DEFAULT_PRISMIC_HOST = "prismic.io";
export const REGION_HOSTS = new Map([
	["us", DEFAULT_PRISMIC_HOST],
	["eu", "eu.prismic.io"],
]);

export function getRegionHost(region: string): string {
	const host = REGION_HOSTS.get(region);
	if (!host) {
		throw new CommandError(
			`Unsupported region "${region}". Use one of: ${[...REGION_HOSTS.keys()].join(", ")}.`,
		);
	}
	return host;
}

export function getDocumentApiEndpoint(repo: string, host: string): string {
	return `https://${repo}.cdn.${host}/api/v2`;
}

const Env = z.object({
	PROD: z.stringbool(),
	PRISMIC_SENTRY_DSN: z._default(z.httpUrl(), DEFAULT_PRISMIC_SENTRY_DSN),
	PRISMIC_SENTRY_ENVIRONMENT: z.optional(z.string()),
	PRISMIC_SENTRY_ENABLED: z.optional(z.stringbool()),
	PRISMIC_TELEMETRY_ENABLED: z.optional(z.stringbool()),
	PRISMIC_HOST: z.optional(z.string()),
	PRISMIC_TOKEN: z.optional(z.string()),
	PRISMIC_DOCS_HOST: z.optional(z.string()),
	PRISMIC_CONFIG_DIR: z.optional(z.string()),
	PRISMIC_TYPE_BUILDER_ENABLED: z.optional(z.stringbool()),
	PRISMIC_SYNC_POLL_MS: z.optional(z.coerce.number().check(z.gte(100))),
	// Only tests set these. Code reads them behind a literal `process.env.PROD`
	// check, which production builds drop, and a bad value reads as unset.
	PRISMIC_AUTH0_DOMAIN: z.optional(z.string()),
	PRISMIC_AUTH0_CLIENT_ID: z.optional(z.string()),
});

export const env = z.parse(Env, {
	...process.env,
	// Replaced at build time by tsdown's `define`, so it must be read literally.
	PROD: process.env.PROD,
});

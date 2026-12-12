import { setTimeout } from "node:timers/promises";

const DEFAULT_HOST = "prismic.io";

type HostConfig = { host?: string };
type AuthConfig = { token: string; host?: string };
type RepoConfig = { repo: string; token: string; host?: string };

export async function login(email: string, password: string, config?: HostConfig): Promise<string> {
	const host = config?.host ?? DEFAULT_HOST;
	const url = new URL("login", `https://auth.${host}/`);
	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email, password }),
	});
	if (!res.ok) throw new Error(`Login failed: ${res.status} ${await res.text()}`);
	return await res.text();
}

export async function createRepository(domain: string, config: AuthConfig): Promise<void> {
	const host = config.host ?? DEFAULT_HOST;
	const url = new URL("app/dashboard/repositories", `https://${host}/`);
	for (let attempt = 1; ; attempt++) {
		const res = await fetch(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: `prismic-auth=${config.token}`,
			},
			body: JSON.stringify({ domain, framework: "next", plan: "personal" }),
		});
		if (res.ok) return;
		if (res.status < 500 || attempt === 4)
			throw new Error(`Failed to create repository ${domain}: ${res.status} ${await res.text()}`);
		await setTimeout(1000 * 2 ** attempt);
		if (await getRepository({ repo: domain, ...config }).catch(() => undefined)) return;
	}
}

export async function deleteRepository(
	domain: string,
	config: AuthConfig & { password: string },
): Promise<void> {
	const host = config.host ?? DEFAULT_HOST;
	const url = new URL("app/settings/delete", `https://${domain}.${host}/`);
	const headers = { "Content-Type": "application/json", Cookie: `prismic-auth=${config.token}` };
	const body = JSON.stringify({ confirm: domain, password: config.password });
	const res = await fetch(url, { method: "POST", headers, body });
	if (!res.ok) {
		// Sometimes deletion returns 500 but actually succeeds — retry once
		const retry = await fetch(url, { method: "POST", headers, body });
		if (!retry.ok) throw new Error(`Failed to delete repository ${domain}`);
	}
}

export async function upsertLocale(
	code: string,
	config: RepoConfig & { isMaster?: boolean },
): Promise<void> {
	const host = config.host ?? DEFAULT_HOST;
	const url = new URL("locale/repository/locales", `https://api.internal.${host}/`);
	url.searchParams.set("repository", config.repo);
	const res = await fetch(url, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${config.token}`,
		},
		body: JSON.stringify({ id: code, isMaster: config.isMaster ?? false }),
	});
	if (!res.ok) throw new Error(`Failed to add locale ${code}: ${res.status} ${await res.text()}`);
}

export async function createWriteToken(config: RepoConfig): Promise<{ token: string }> {
	const host = config.host ?? DEFAULT_HOST;
	const url = new URL("settings/security/token", `https://${config.repo}.${host}/`);
	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json", Cookie: `prismic-auth=${config.token}` },
		body: JSON.stringify({ app_name: "Prismic CLI Test" }),
	});
	if (!res.ok) throw new Error(`Failed to create write token: ${res.status} ${await res.text()}`);
	const data = await res.json();
	return { token: data.token };
}

export async function deleteWriteToken(tokenValue: string, config: RepoConfig): Promise<void> {
	const host = config.host ?? DEFAULT_HOST;
	const url = new URL(`settings/security/token/${tokenValue}`, `https://${config.repo}.${host}/`);
	const res = await fetch(url, {
		method: "DELETE",
		headers: { Cookie: `prismic-auth=${config.token}` },
	});
	if (!res.ok && res.status !== 404)
		throw new Error(`Failed to delete write token: ${res.status} ${await res.text()}`);
}

async function getRepository(config: RepoConfig): Promise<{
	name: string;
	framework: string;
	simulatorUrl?: string;
	quotas?: { sliceMachineEnabled: boolean };
}> {
	const host = config.host ?? DEFAULT_HOST;
	const url = new URL("repository/", `https://api.internal.${host}/`);
	url.searchParams.set("repository", config.repo);
	const res = await fetch(url, {
		headers: { Authorization: `Bearer ${config.token}` },
	});
	if (!res.ok) throw new Error(`Failed to get repository: ${res.status} ${await res.text()}`);
	return await res.json();
}

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { captureOutput, it, waitForLoginPrompt } from "./it";
import {
	deleteRepository,
	getCustomTypes,
	getMCPActivationStatus,
	getPreviews,
	getRepository,
} from "./prismic";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic repo create [options]");
	expect(stdout).toContain("generates a random domain");
	expect(stdout).toContain("--host");
});

it("creates a repository seeded from the starter", async ({
	expect,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Repository created:");

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));

	const repository = await getRepository({ repo: domain!, token, host });
	expect(repository.framework).toBe("next");
	expect(repository.quotas?.sliceMachineEnabled).toBe(true);

	const customTypes = await getCustomTypes({ repo: domain!, token, host });
	expect(customTypes.map((customType) => customType.id)).toContain("page");
});

it("creates an empty repository with --empty", async ({
	expect,
	prismic,
	home,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create", "--empty"], {
		nodeOptions: { cwd: fileURLToPath(home) },
	});
	expect(exitCode, stderr).toBe(0);

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));

	expect(stdout).not.toContain("prismic init --repo");
	await expect(getCustomTypes({ repo: domain!, token, host })).resolves.toEqual([]);
	await expect(getPreviews({ repo: domain!, token, host })).resolves.toEqual([]);
});

it("creates a repository outside a project", async ({
	expect,
	prismic,
	home,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create"], {
		nodeOptions: { cwd: fileURLToPath(home) },
	});
	expect(exitCode, stderr).toBe(0);

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));
});

it("creates a repository with --framework outside a project", async ({
	expect,
	prismic,
	home,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create", "--framework", "nuxt"], {
		nodeOptions: { cwd: fileURLToPath(home) },
	});
	expect(exitCode, stderr).toBe(0);

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));

	const repository = await getRepository({ repo: domain!, token, host });
	expect(repository.framework).toBe("nuxt");
});

it("rejects an unsupported --framework", async ({ expect, prismic }) => {
	const { stderr, exitCode } = await prismic("repo", ["create", "--framework", "invalid"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain('Unsupported framework "invalid"');
});

it("fails without creating a repository when package.json is invalid", async ({
	expect,
	project,
	prismic,
}) => {
	await writeFile(new URL("package.json", project), "{");
	const { stdout, stderr, exitCode } = await prismic("repo", ["create"]);
	expect(exitCode).toBe(1);
	expect(stderr).toContain("package.json");
	expect(stdout).not.toContain("Repository created:");
});

it("creates a repository the Prismic MCP server can use", async ({
	expect,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create"]);
	expect(exitCode, stderr).toBe(0);

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));

	// The Prismic MCP server is on by default for every new repository.
	const status = await getMCPActivationStatus({ repo: domain!, token, host });
	expect(["active", "activating"]).toContain(status);
});

it("creates a repository with a name", async ({
	expect,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const name = `Test ${crypto.randomUUID().slice(0, 8)}`;
	const { stdout, stderr, exitCode } = await prismic("repo", ["create", "--name", name]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Repository created:");

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));

	const repository = await getRepository({ repo: domain!, token, host });
	expect(repository.name).toBe(name);
});

it("warns that --lang is deprecated", async ({
	expect,
	prismic,
	token,
	host,
	password,
	onTestFinished,
}) => {
	const { stdout, stderr, exitCode } = await prismic("repo", ["create", "--lang", "fr-fr"]);
	expect(exitCode, stderr).toBe(0);

	const domain = stdout.match(/Repository created: (\S+)/)?.[1];
	expect(domain).toBeDefined();

	onTestFinished(() => deleteRepository(domain!, { token, password, host }));

	expect(stderr).toContain("--lang is deprecated.");
});

it("starts a guest account when not logged in, and picks it up again after a logout", async ({
	expect,
	prismic,
	logout,
	token,
	host,
	password,
	onTestFinished,
}) => {
	await logout();

	const claimLinks = [];
	for (let i = 0; i < 2; i++) {
		const { stdout, stderr, exitCode } = await prismic("repo", ["create"], {
			nodeOptions: { env: { CI: "" } },
		});
		expect(exitCode, stderr).toBe(0);
		const domain = stdout.match(/Repository created: (\S+)/)?.[1];
		expect(domain).toBeDefined();
		onTestFinished(() => deleteRepository(domain!, { token, password, host }));
		claimLinks.push(
			stderr.match(
				/Guest account, disabled in [\d,]+ days \(2099-01-01T02:00Z\)\. Claim it to keep your work: (http:\/\/127\.0\.0\.1:\d+\/dashboard\/claim\?code=\S+)/,
			)?.[1],
		);
		await prismic("logout");
	}
	expect(claimLinks[0]).toBeDefined();
	expect(claimLinks[1]).toBe(claimLinks[0]);
});

it("doesn't start a new guest account to get around a disabled one", async ({
	expect,
	prismic,
	login,
}) => {
	await login({
		guest: {
			claimUrl: "https://example.com/claim",
			disablesAt: Date.now() - 60_000,
			deletesAt: Date.now() + 14 * 24 * 60 * 60 * 1000,
		},
	});
	await prismic("logout");
	const { stderr, exitCode } = await prismic("repo", ["create"], {
		nodeOptions: { env: { CI: "" } },
	});
	expect(exitCode).toBe(1);
	expect(stderr.trim()).toMatch(
		/^Your guest account is disabled and will be deleted in 14 days \(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z\)\. Claim it to carry on: https:\/\/example\.com\/claim$/,
	);
});

it("asks to log in again when the login expired, even with a guest account set aside", async ({
	expect,
	prismic,
	login,
}) => {
	// Auth0 no longer knows this refresh token.
	await login({
		refreshToken: "ended",
		expiresAt: Date.now() - 1000,
		parkedGuest: {
			claimUrl: "https://example.com/claim",
			disablesAt: Date.now() + 3 * 60 * 60 * 1000,
			deletesAt: Date.now() + 14 * 24 * 60 * 60 * 1000,
		},
	});
	const proc = prismic("repo", ["create"], { nodeOptions: { env: { CI: "" } } });
	const output = captureOutput(proc);
	await waitForLoginPrompt(expect, output);
	expect(output()).toContain("Your login expired.");
	expect(output()).toMatch(
		/You also have a pending guest account that will be deleted in 14 days \(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z\)\. Claim it to keep your work: https:\/\/example\.com\/claim/,
	);
});

it("doesn't start a guest account on CI", async ({ expect, prismic, logout }) => {
	await logout();
	const { stderr, exitCode } = await prismic("repo", ["create"], {
		nodeOptions: { env: { CI: "true" } },
	});
	expect(exitCode).toBe(1);
	expect(stderr).not.toContain("Guest account");
	expect(stderr).toContain("Not logged in. Run `prismic login` first.");
});

it("logs in when Prismic can't start a guest account", async ({
	expect,
	prismic,
	logout,
	auth0,
}) => {
	for (const status of [429, 409, 500]) {
		await logout();
		auth0.respondOnce("/authentication/guest", { status });
		const proc = prismic("repo", ["create"], { nodeOptions: { env: { CI: "" } } });
		const output = captureOutput(proc);
		await waitForLoginPrompt(expect, output);
		expect(output()).toContain("Couldn't start a guest account.");
		proc.kill();
	}
});

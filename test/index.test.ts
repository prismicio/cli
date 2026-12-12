import { mkdir, writeFile } from "node:fs/promises";

import packageJson from "../package.json" with { type: "json" };
import { it } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("", ["--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic <command> [options]");
	for (const tool of ["setup", "model", "docs", "settings", "draft"])
		expect(stdout).toContain(tool);
});

it("prints help text by default", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("");
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic <command> [options]");
});

it("prints an update notification when a newer version is cached", async ({
	expect,
	home,
	prismic,
}) => {
	const configDir = new URL(".config/prismic/", home);
	await mkdir(configDir, { recursive: true });
	await writeFile(
		new URL("update-notifier.json", configDir),
		JSON.stringify({
			latestKnownVersion: "99.0.0",
			lastUpdateCheckAt: Date.now(),
		}),
	);

	const { stdout, stderr } = await prismic("", ["--version"], {
		nodeOptions: { env: { NO_UPDATE_NOTIFIER: "0" } },
	});

	expect(stdout).toContain(packageJson.version);
	expect(stderr).toContain("Update available");
	expect(stderr).toContain("99.0.0");
});

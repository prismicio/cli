import { createServer } from "node:http";

import { describe } from "vitest";

import { it } from "./it";
import { addPreview, getPreviews, getRepository } from "./prismic";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("connect", ["--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic connect [options]");
});

// Both tests use the development server's port.
describe("with the development server port", { concurrent: false }, () => {
	it.scoped({ isolateRepo: true });

	it("fails when the development server is not running", async ({ expect, prismic }) => {
		const { stderr, exitCode } = await prismic("connect");
		expect(exitCode).toBe(1);
		expect(stderr).toContain("Could not reach http://localhost:3000/slice-simulator");
		expect(stderr).toContain("Start your development server");
	});

	it("points the repository at the development server", async ({
		expect,
		prismic,
		repo,
		token,
		host,
		onTestFinished,
	}) => {
		await addPreview("https://prismic-starter-next-1a2b3c4d.vercel.app/api/preview", "Starter", {
			repo,
			token,
			host,
		});
		const server = createServer((_req, res) => res.end("ok")).listen(3000);
		onTestFinished(() => void server.close());

		const { stdout, stderr, exitCode } = await prismic("connect");
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain(`Connected repository "${repo}" to http://localhost:3000.`);

		const previews = await getPreviews({ repo, token, host });
		expect(previews.map((preview) => preview.url)).toEqual(["http://localhost:3000/api/preview"]);

		const repository = await getRepository({ repo, token, host });
		expect(repository.simulatorUrl).toBe("http://localhost:3000/slice-simulator");
	}, 60_000);
});

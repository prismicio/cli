import { mkdir, writeFile } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { SharedSliceModel } from "@prismicio/types-internal";
import lzString from "lz-string";
import { describe } from "vitest";

import { it } from "./it";
import { addPreview, setSimulatorUrl } from "./prismic";

const slice: SharedSliceModel = {
	id: "quote",
	type: "SharedSlice",
	name: "Quote",
	description: "",
	variations: [
		{
			id: "default",
			name: "Default",
			description: "",
			docURL: "",
			imageUrl: "",
			version: "initial",
			primary: {
				quote: { type: "StructuredText", config: { label: "Quote", multi: "paragraph" } },
				author: { type: "Text", config: { label: "Author" } },
			},
		},
	],
};

async function writeLocalSlice(project: URL, model: SharedSliceModel): Promise<void> {
	await mkdir(new URL(".prismic/slices/", project), { recursive: true });
	await writeFile(new URL(`.prismic/slices/${model.id}.json`, project), JSON.stringify(model));
}

async function serve(listener: RequestListener): Promise<{ url: string; server: Server }> {
	const server = createServer(listener);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}

const texts = (value: unknown): string[] =>
	typeof value === "string"
		? [value]
		: Array.isArray(value)
			? value.flatMap(texts)
			: value && typeof value === "object"
				? Object.values(value).flatMap(texts)
				: [];

/** A site with a toolbar, a preview route, and a slice simulator that renders `state` on the server. */
function workingSite(repo: string): RequestListener {
	return (request, response) => {
		const url = new URL(request.url!, "http://localhost");
		if (url.pathname === "/api/preview") {
			response.writeHead(307, { Location: "/" }).end();
			return;
		}
		const state = url.searchParams.get("state");
		const slices: { primary: unknown }[] = state
			? JSON.parse(lzString.decompressFromEncodedURIComponent(state))
			: [];
		const body =
			url.pathname === "/slice-simulator"
				? `<div class="slice-simulator"><div class="slice-simulator--root"><div data-slice-zone>${slices.map((s) => `<section>${texts(s.primary).join(" ")}</section>`).join("")}</div></div></div>`
				: "<h1>Home</h1>";
		response
			.writeHead(200, {
				"Content-Type": "text/html",
				"Cache-Control": "public, s-maxage=60",
				Age: "3",
			})
			.end(
				`<!doctype html><body>${body}<script async defer src="https://static.cdn.prismic.io/prismic.js?new=true&repo=${repo}"></script></body>`,
			);
	};
}

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("check", ["--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic check <url> [options]");
});

it("fails when the site doesn't answer", async ({ expect, prismic }) => {
	const { server, url } = await serve(() => {});
	server.close();
	const { stdout, exitCode } = await prismic("check", [url]);
	expect(exitCode).toBe(1);
	expect(stdout).toContain(`- FAIL: ${url} doesn't answer`);
});

it("reports what a broken site must fix", async ({ expect, prismic, project }) => {
	await writeLocalSlice(project, slice);
	const { server, url } = await serve((_request, response) => {
		response.writeHead(500, { "X-Frame-Options": "DENY" }).end("error");
	});
	try {
		const { stdout, exitCode } = await prismic("check", [url, "--skip-draft"]);
		expect(exitCode, stdout).toBe(1);
		expect(stdout).toContain(`- FAIL: No preview URL is registered for ${url}`);
		expect(stdout).toContain("- FAIL: /api/preview fails without a token (HTTP 500)");
		expect(stdout).toContain("- FAIL: /slice-simulator doesn't answer 200 (HTTP 500)");
		expect(stdout).toContain("Fix: ");
		expect(stdout).toContain("prismic docs view integrate#slice-simulator");
		expect(stdout).toContain("Fix every FAIL");
	} finally {
		server.close();
	}
});

it("recognizes a page served from the build output", async ({ expect, prismic, project }) => {
	const html = "<!doctype html><body><h1>Home</h1></body>";
	await mkdir(new URL(".output/public/", project), { recursive: true });
	await writeFile(new URL(".output/public/index.html", project), html);
	const { server, url } = await serve((_request, response) => {
		response.writeHead(200, { "Content-Type": "text/html" }).end(html);
	});
	try {
		const { stdout } = await prismic("check", [url, "--skip-draft"]);
		expect(stdout).toContain(
			"- PASS: The page comes from build output (same HTML as .output/public/index.html)",
		);
	} finally {
		server.close();
	}
});

it("doesn't count a cache lifetime as a cache", async ({ expect, prismic }) => {
	const { server, url } = await serve((_request, response) => {
		response
			.writeHead(200, {
				"Content-Type": "text/html",
				"Cache-Control": "public, max-age=60, s-maxage=60",
			})
			.end("<!doctype html><body><h1>Home</h1></body>");
	});
	try {
		const { stdout, exitCode } = await prismic("check", [url, "--skip-draft"]);
		expect(exitCode, stdout).toBe(1);
		expect(stdout).toContain(
			"- FAIL: The page looks rendered on each request, with no cache in front of it (cache-control: public, max-age=60, s-maxage=60; a lifetime alone isn't a cache)",
		);
		expect(stdout).toContain("NOT DONE: ");
	} finally {
		server.close();
	}
});

describe("with an isolated repository", () => {
	it.scoped({ isolateRepo: true });

	it("passes a site that integrates Prismic", async ({
		expect,
		prismic,
		project,
		repo,
		token,
		host,
	}) => {
		await writeLocalSlice(project, slice);
		const { server, url } = await serve(workingSite(repo));
		try {
			await addPreview(`${url}/api/preview`, "Check", { repo, token, host });
			await setSimulatorUrl(`${url}/slice-simulator`, { repo, token, host });
			const { stdout, exitCode } = await prismic("check", [url]);
			expect(exitCode, stdout).toBe(2);
			expect(stdout).toContain("- PASS: A preview URL is registered for this site");
			expect(stdout).toContain(`- PASS: / loads the Prismic toolbar for ${repo}`);
			expect(stdout).toContain("- PASS: The page comes from a cache or from build output (age: 3)");
			expect(stdout).toContain(
				"- PASS: /api/preview without a token answers without an error (HTTP 307)",
			);
			expect(stdout).toContain("- PASS: Slice quote (default) renders in the simulator");
			expect(stdout).toContain("- WARN: No webhook is registered for publishes");
			expect(stdout).not.toContain("- FAIL");
			expect(stdout).toContain("NOT DONE: freshness unproven");
			expect(stdout).toContain(
				`Next step: run \`npx prismic check ${url}/ --publish-test --rebuild`,
			);
		} finally {
			server.close();
		}
	});

	it("fails a slice that doesn't render from state", async ({
		expect,
		prismic,
		project,
		repo,
		token,
		host,
	}) => {
		await writeLocalSlice(project, slice);
		const site = workingSite(repo);
		const { server, url } = await serve((request, response) => {
			// Ignore `state`, as a simulator that renders only in the browser does.
			request.url = request.url!.replace(/\?.*/, "");
			site(request, response);
		});
		try {
			await setSimulatorUrl(`${url}/slice-simulator`, { repo, token, host });
			const { stdout, exitCode } = await prismic("check", [url, "--skip-draft"]);
			expect(exitCode, stdout).toBe(1);
			expect(stdout).toContain(
				"- FAIL: Slice quote (default) doesn't render its content from `state`",
			);
		} finally {
			server.close();
		}
	});

	it("accepts an official SDK's slice simulator that renders in the browser", async ({
		expect,
		prismic,
		project,
		repo,
		token,
		host,
	}) => {
		await writeLocalSlice(project, slice);
		const site = workingSite(repo);
		const { server, url } = await serve((request, response) => {
			const { pathname } = new URL(request.url!, "http://localhost");
			if (pathname === "/_app/simulator.js") {
				// What a bundle of the SDKs' <SliceSimulator> keeps after minification.
				response
					.writeHead(200, { "Content-Type": "text/javascript" })
					.end(
						'const a="slice-simulator--root";s.on("slices",f,"simulator-slices");throw new Error("Receiver is not ready, use `ChannelReceiver.ready()` first")',
					);
				return;
			}
			if (pathname === "/slice-simulator") {
				response
					.writeHead(200, { "Content-Type": "text/html" })
					.end(
						'<!doctype html><head><link rel="modulepreload" href="/_app/simulator.js"></head><body><div id="app"></div></body>',
					);
				return;
			}
			site(request, response);
		});
		try {
			await setSimulatorUrl(`${url}/slice-simulator`, { repo, token, host });
			const { stdout } = await prismic("check", [url, "--skip-draft"]);
			expect(stdout).toContain(
				"- PASS: The page runs an official SDK's slice simulator component (found in /_app/simulator.js",
			);
			expect(stdout).toContain("- PASS: Slice quote (default) answers 200");
			expect(stdout).not.toContain("Slice quote (default) doesn't render");
		} finally {
			server.close();
		}
	});
});

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { sep } from "node:path";

import { failInstall, it, useSvelteKit } from "./it";

it("supports --help", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--help"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("prismic gen setup [options]");
});

it("generates setup files", { timeout: 30_000 }, async ({ expect, project, prismic }) => {
	const { stderr, exitCode, stdout } = await prismic("gen", ["setup"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("Generated setup files");

	// Test fixture is a Next.js App Router project without tsconfig.json,
	// so files use .js/.jsx extensions.
	await expect(project).toHaveFile("prismicio.js");
	await expect(project).toHaveFile("app/slice-simulator/page.jsx");
	await expect(project).toHaveFile("app/api/preview/route.js");
	await expect(project).toHaveFile("app/api/exit-preview/route.js");
	await expect(project).toHaveFile("app/api/revalidate/route.js");

	// Check for package installation
	await expect(project).toHaveFile("package-lock.json");
});

it.for(["eu.prismic.io", "wroom.io"])(
	"points a Next.js project at the %s host",
	async (host, { expect, project, prismic, repo }) => {
		await writeFile(
			new URL("prismic.config.json", project),
			JSON.stringify({ repositoryName: repo, host }),
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"], {
			nodeOptions: { env: { PRISMIC_HOST: "" } },
		});
		expect(exitCode, stderr).toBe(0);
		const client = await readFile(new URL("prismicio.js", project), "utf8");
		expect(client).toContain(`host: "${host}",`);
		expect(client).not.toContain("documentAPIEndpoint");
		expect(stdout).toContain(`<PrismicPreview repositoryName={repositoryName} host="${host}" />`);
	},
);

it("uses the login's host in a project without a host", async ({
	expect,
	project,
	prismic,
	login,
}) => {
	await login({ host: "eu.prismic.io" });

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"], {
		nodeOptions: { env: { PRISMIC_HOST: "" } },
	});
	expect(exitCode, stderr).toBe(0);
	await expect(project).toHaveFile("prismicio.js", { contains: 'host: "eu.prismic.io",' });
});

it(
	"generates App Router files at the root when src/ also exists",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await mkdir(new URL("src/slices/", project), { recursive: true });

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);

		await expect(project).toHaveFile("prismicio.js", { contains: `"./prismic.config.json"` });
		await expect(project).toHaveFile("app/slice-simulator/page.jsx", {
			contains: `"../../src/slices"`,
		});
		await expect(project).toHaveFile("app/api/preview/route.js");
		await expect(project).not.toHaveFile("src/prismicio.js");
		await expect(project).not.toHaveFile("src/pages/api/preview.js");
	},
);

it(
	"generates App Router files in src/app",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await rm(new URL("app/", project), { recursive: true });
		await mkdir(new URL("src/app/", project), { recursive: true });

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);

		await expect(project).toHaveFile("src/prismicio.js", { contains: `"../prismic.config.json"` });
		await expect(project).toHaveFile("src/app/slice-simulator/page.jsx", {
			contains: `"../../slices"`,
		});
		await expect(project).toHaveFile("src/app/api/preview/route.js");
		await expect(project).not.toHaveFile("prismicio.js");
	},
);

it("skips existing files", { timeout: 30_000 }, async ({ expect, project, prismic }) => {
	const customContent = "// custom client file\n";
	await writeFile(new URL("prismicio.js", project), customContent);

	const { stderr, exitCode } = await prismic("gen", ["setup"]);
	expect(exitCode, stderr).toBe(0);

	await expect(project).toHaveFile("prismicio.js", { contains: "// custom client file" });
});

it("skips installation with --no-install", async ({ expect, project, prismic }) => {
	const { stderr, exitCode, stdout } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).not.toContain("Installing dependencies");
	expect(stdout).toContain("Generated setup files");

	await expect(project).not.toHaveFile("package-lock.json");
	await expect(project).toHaveFile("prismicio.js");
});

it("reports a new major version of an existing dependency", async ({
	expect,
	project,
	prismic,
}) => {
	await writeFile(
		new URL("package.json", project),
		JSON.stringify({ dependencies: { next: "latest", "@prismicio/client": "^6.0.0" } }),
	);

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toMatch(
		/Updated @prismicio\/client from \^6\.0\.0 to \^\d+\S*\. Check your code for breaking changes/,
	);
});

it("updates a dev dependency where it is listed", async ({ expect, project, prismic }) => {
	await writeFile(
		new URL("package.json", project),
		JSON.stringify({
			dependencies: { next: "latest" },
			devDependencies: { "@prismicio/client": "^7.0.0" },
		}),
	);

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	const packageJson = JSON.parse(await readFile(new URL("package.json", project), "utf8"));
	expect(packageJson.dependencies).not.toHaveProperty("@prismicio/client");
	expect(packageJson.devDependencies).toHaveProperty("@prismicio/client");
});

it("does not report an update from a range without a version", async ({
	expect,
	project,
	prismic,
}) => {
	await writeFile(
		new URL("package.json", project),
		JSON.stringify({ dependencies: { next: "latest", "@prismicio/client": "latest" } }),
	);

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).not.toContain("Updated @prismicio/client");
});

it("tells the user how to finish when the install fails", async ({ expect, project, prismic }) => {
	await failInstall(project);

	const { stderr, exitCode } = await prismic("gen", ["setup"]);
	expect(exitCode, stderr).toBe(0);
	expect(stderr).toContain("Could not install dependencies. Run `npm install` to finish.");
	expect(stderr).toContain("The rest of the setup is done.");
});

it("prints instructions for adding the preview component", async ({ expect, prismic }) => {
	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("add <PrismicPreview> to your root layout");
	expect(stdout).toContain("app/layout.jsx");
	expect(stdout).toContain('import { PrismicPreview } from "@prismicio/next";');
	expect(stdout).toContain("<PrismicPreview repositoryName={repositoryName} />");
});

it("ignores the component in node_modules", async ({ expect, project, prismic }) => {
	// @prismicio/next ships PrismicPreview, so an installed dependency must not
	// count as the project rendering it.
	await mkdir(new URL("node_modules/@prismicio/next/", project), { recursive: true });
	await writeFile(
		new URL("node_modules/@prismicio/next/index.js", project),
		"export const PrismicPreview = () => {};",
	);

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain("add <PrismicPreview> to your root layout");
});

it("skips the instructions when the project renders the component", async ({
	expect,
	project,
	prismic,
}) => {
	await writeFile(new URL("app/layout.jsx", project), '<PrismicPreview repositoryName="a" />');

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).not.toContain("PrismicPreview");
});

it(
	"does not ask for the preview component in a layout it generated itself",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).not.toContain("add <PrismicPreview>");
		const layout = await readFile(new URL("src/routes/+layout.svelte", project), "utf8");
		expect(layout).toContain("const { data, children } = $props();");
		expect(layout).toContain("<PrismicPreview repositoryName={data.repositoryName} />");
		expect(layout).not.toContain("#lib/prismicio");
	},
);

it.for(["eu.prismic.io", "wroom.io"])(
	"points a SvelteKit project at the %s host",
	{ timeout: 30_000 },
	async (host, { expect, project, prismic, repo }) => {
		await useSvelteKit(project);
		await writeFile(
			new URL("prismic.config.json", project),
			JSON.stringify({ repositoryName: repo, host }),
		);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"], {
			nodeOptions: { env: { PRISMIC_HOST: "" } },
		});
		expect(exitCode, stderr).toBe(0);
		const client = await readFile(new URL("src/lib/prismicio.js", project), "utf8");
		expect(client).toContain(`host: "${host}",`);
		expect(client).not.toContain("documentAPIEndpoint");
		await expect(project).toHaveFile("src/routes/+layout.svelte", {
			contains: `<PrismicPreview repositoryName={data.repositoryName} host="${host}" />`,
		});
	},
);

it(
	"asks for the preview component with the project's host in SvelteKit",
	{ timeout: 30_000 },
	async ({ expect, project, prismic, repo }) => {
		await useSvelteKit(project);
		await writeFile(
			new URL("prismic.config.json", project),
			JSON.stringify({ repositoryName: repo, host: "eu.prismic.io" }),
		);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+layout.svelte", project), "{@render children()}");

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"], {
			nodeOptions: { env: { PRISMIC_HOST: "" } },
		});
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain(
			'<PrismicPreview repositoryName={data.repositoryName} host="eu.prismic.io" />',
		);
	},
);

it(
	"points a SvelteKit 2 client at the project's host",
	{ timeout: 30_000 },
	async ({ expect, project, prismic, repo }) => {
		await useSvelteKit(project, "^2.27.0");
		await writeFile(
			new URL("prismic.config.json", project),
			JSON.stringify({ repositoryName: repo, host: "eu.prismic.io" }),
		);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"], {
			nodeOptions: { env: { PRISMIC_HOST: "" } },
		});
		expect(exitCode, stderr).toBe(0);
		await expect(project).toHaveFile("src/lib/prismicio.js", {
			contains: 'host: "eu.prismic.io",',
		});
		await expect(project).toHaveFile("src/routes/+layout.svelte", {
			contains: "<PrismicPreview repositoryName={data.repositoryName} />",
		});
	},
);

it(
	"generates a slice simulator page with a snippet",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		const page = await readFile(
			new URL("src/routes/slice-simulator/+page.svelte", project),
			"utf8",
		);
		// The closing tag must be "</script>", not the bundler-escaped "<\/script>".
		expect(page).toContain("</script>");
		expect(page).toContain("import { components } from '#lib/slices/index.js';");
		expect(page).toContain("{#snippet children({ slices })}");
		expect(page).not.toContain("let:slices");
	},
);

it(
	"declares the Prismic environment variable in a new SvelteKit env file",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		const env = await readFile(new URL("src/env.js", project), "utf8");
		expect(env).toContain("PUBLIC_PRISMIC_ENVIRONMENT: {");
		expect(env).toContain("public: true,");
		const client = await readFile(new URL("src/lib/prismicio.js", project), "utf8");
		expect(client).toContain("import { PUBLIC_PRISMIC_ENVIRONMENT } from '$app/env/public';");
		expect(stdout).not.toContain("PUBLIC_PRISMIC_ENVIRONMENT");
	},
);

it(
	"asks for the Prismic environment variable in an existing SvelteKit env file",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		const env =
			'import { defineEnvVars } from "@sveltejs/kit/env";\n' +
			"export const variables = defineEnvVars({ API_KEY: {} });\n";
		await mkdir(new URL("src/", project), { recursive: true });
		await writeFile(new URL("src/env.ts", project), env);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(await readFile(new URL("src/env.ts", project), "utf8")).toBe(env);
		await expect(project).not.toHaveFile("src/env.js");
		expect(stdout).toContain("Action required: add PUBLIC_PRISMIC_ENVIRONMENT to src/env.ts.");
		expect(stdout).toContain("  PUBLIC_PRISMIC_ENVIRONMENT: {");
	},
);

it(
	"defines the preview matcher in a new SvelteKit params file",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).toHaveFile("src/params.js", {
			contains: 'import { defineParams } from "@sveltejs/kit/params";',
		});
		await expect(project).toHaveFile("src/params.js", {
			contains: 'preview: (param) => (param === "preview" ? param : undefined),',
		});
		await expect(project).not.toHaveFile("src/params/preview.js");
		expect(stdout).not.toContain("preview matcher");
	},
);

it(
	"asks for the preview matcher in an existing SvelteKit params file",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		const params =
			'import { defineParams } from "@sveltejs/kit/params";\n' +
			"export const params = defineParams({ id: (param) => param });\n";
		await mkdir(new URL("src/", project), { recursive: true });
		await writeFile(new URL("src/params.ts", project), params);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(await readFile(new URL("src/params.ts", project), "utf8")).toBe(params);
		await expect(project).not.toHaveFile("src/params.js");
		expect(stdout).toContain("Action required: add a preview matcher to src/params.ts.");
		expect(stdout).toContain('  preview: (param) => (param === "preview" ? param : undefined),');
	},
);

it(
	"does not ask for the Prismic environment variable when the env file declares it",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/", project), { recursive: true });
		await writeFile(
			new URL("src/env.js", project),
			"export const variables = { PUBLIC_PRISMIC_ENVIRONMENT: { public: true } };\n",
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).not.toContain("PUBLIC_PRISMIC_ENVIRONMENT");
	},
);

it(
	"sets up a SvelteKit 2 project with @prismicio/svelte v2",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project, "^2.27.0");

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		const packageJson = JSON.parse(await readFile(new URL("package.json", project), "utf8"));
		expect(packageJson.dependencies["@prismicio/svelte"]).toBe("^2");
		await expect(project).toHaveFile("src/lib/prismicio.js", {
			contains: "import { env } from '$env/dynamic/public';",
		});
		await expect(project).toHaveFile("src/routes/slice-simulator/+page.svelte", {
			contains: "<SliceSimulator let:slices>",
		});
		await expect(project).toHaveFile("src/routes/+layout.server.js", {
			contains: 'import { repositoryName } from "$lib/prismicio";',
		});
		await expect(project).not.toHaveFile("src/env.js");
		await expect(project).toHaveFile("src/params/preview.js", {
			contains: "export function match",
		});
		await expect(project).not.toHaveFile("src/params.js");
	},
);

it(
	"returns the repository name from a SvelteKit server layout",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		const serverLayout = await readFile(new URL("src/routes/+layout.server.js", project), "utf8");
		expect(serverLayout).toContain('import { repositoryName } from "#lib/prismicio.js";');
		expect(serverLayout).toContain('export const prerender = "auto";');
		expect(serverLayout).toContain("return { repositoryName };");
	},
);

it(
	"leaves the Vite config unchanged",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		const viteConfig =
			'import { sveltekit } from "@sveltejs/kit/vite";\n' +
			'import { defineConfig } from "vite";\n\n' +
			"export default defineConfig({ plugins: [sveltekit()] });\n";
		await writeFile(new URL("vite.config.js", project), viteConfig);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(await readFile(new URL("vite.config.js", project), "utf8")).toBe(viteConfig);
	},
);

it(
	"asks for the repository name in an existing SvelteKit server layout",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+layout.svelte", project), "{@render children()}");
		const serverLayout = 'export const load = () => ({ user: "x" });';
		await writeFile(new URL("src/routes/+layout.server.js", project), serverLayout);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(await readFile(new URL("src/routes/+layout.server.js", project), "utf8")).toBe(
			serverLayout,
		);
		expect(stdout).toContain("<PrismicPreview repositoryName={data.repositoryName} />");
		expect(stdout).toContain("Return repositoryName from load in src/routes/+layout.server.js");
	},
);

it(
	"asks for the repository name in a server layout written in the other language",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+layout.svelte", project), "{@render children()}");
		await writeFile(
			new URL("src/routes/+layout.server.ts", project),
			'export const load = () => ({ user: "x" });',
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("src/routes/+layout.server.js");
		expect(stdout).toContain("Return repositoryName from load in src/routes/+layout.server.ts");
	},
);

it(
	"does not generate a layout next to a server layout without the repository name",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(
			new URL("src/routes/+layout.server.js", project),
			'export const load = () => ({ user: "x" });',
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("src/routes/+layout.svelte");
		expect(stdout).toContain("<PrismicPreview repositoryName={data.repositoryName} />");
		expect(stdout).toContain("Return repositoryName from load in src/routes/+layout.server.js");
	},
);

it(
	"does not ask for the repository name in a server layout that already returns it",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+layout.svelte", project), "{@render children()}");
		await writeFile(
			new URL("src/routes/+layout.server.js", project),
			'import { repositoryName } from "#lib/prismicio.js";\nexport const load = () => ({ repositoryName });',
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain("<PrismicPreview repositoryName={data.repositoryName} />");
		expect(stdout).not.toContain("+layout.server");
	},
);

it("supports Next.js Cache Components", async ({ expect, project, prismic }) => {
	await writeFile(new URL("next.config.mjs", project), "export default { cacheComponents: true };");

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).not.toContain("enableAutoPreviews");

	const client = await readFile(new URL("prismicio.js", project), "utf8");
	expect(client).not.toContain("fetchOptions");
	expect(client).not.toContain("enableAutoPreviews");
	await expect(project).toHaveFile("app/api/revalidate/route.js", {
		contains: "revalidatePrismicPages(body.documents)",
	});
	await expect(project).toHaveFile("app/slice-simulator/loading.jsx", {
		contains: "export default function Loading()",
	});
});

it("deletes the Next.js starter home page", async ({ expect, project, prismic }) => {
	await writeFile(
		new URL("app/page.tsx", project),
		'import Image from "next/image";\n\nexport default function Home() {\n  return <h1>To get started, edit the <code>page.tsx</code> file.</h1>;\n}\n',
	);

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	await expect(project).not.toHaveFile("app/page.tsx");
});

it("deletes the Next.js Pages Router starter home page", async ({ expect, project, prismic }) => {
	await rm(new URL("app/", project), { recursive: true });
	await mkdir(new URL("pages/", project));
	await writeFile(
		new URL("pages/index.js", project),
		"export default function Home() {\n  return <p>Get started by editing <code>pages/index.js</code></p>;\n}\n",
	);

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	await expect(project).not.toHaveFile("pages/index.js");
});

it("keeps a Next.js starter home page with added components", async ({
	expect,
	project,
	prismic,
}) => {
	const homePage =
		'import Hero from "./Hero";\n\nexport default function Home() {\n  return <><Hero /><p>Get started by editing <code>app/page.tsx</code></p></>;\n}\n';
	await writeFile(new URL("app/page.tsx", project), homePage);

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(await readFile(new URL("app/page.tsx", project), "utf8")).toBe(homePage);
});

it("keeps a changed Next.js home page", async ({ expect, project, prismic }) => {
	const homePage = "export default function Home() {\n  return <h1>My site</h1>;\n}\n";
	await writeFile(new URL("app/page.tsx", project), homePage);

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(await readFile(new URL("app/page.tsx", project), "utf8")).toBe(homePage);
});

it("works when Next.js is declared but not installed", async ({ expect, project, prismic }) => {
	// node_modules is absent, so the Next.js version cannot be read.
	await rm(new URL("node_modules/next/", project), { recursive: true });

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);

	await expect(project).toHaveFile("app/api/revalidate/route.js");
});

it("generates a Next.js 15 revalidate route before Next.js is installed", async ({
	expect,
	project,
	prismic,
}) => {
	await rm(new URL("node_modules/next/", project), { recursive: true });
	await writeFile(
		new URL("package.json", project),
		JSON.stringify({ dependencies: { next: "^15.0.0" } }),
	);

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);

	await expect(project).toHaveFile("app/api/revalidate/route.js", {
		contains: 'revalidateTag("prismic");',
	});
});

it(
	"prints SvelteKit instructions when the project already has a root layout",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+layout.svelte", project), "{@render children()}");

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain("src/routes/+layout.svelte");
		expect(stdout).toContain('import { PrismicPreview } from "@prismicio/svelte/kit";');
		expect(stdout).toContain("-   let { children } = $props();");
		expect(stdout).toContain("+   let { data, children } = $props();");
		expect(stdout).toContain("+ <PrismicPreview repositoryName={data.repositoryName} />");
		expect(stdout).toContain("prismic docs view sveltekit");
	},
);

async function useNuxt(
	project: URL,
	cli?: { addsModule?: boolean; exitCode?: number },
): Promise<void> {
	await writeFile(
		new URL("package.json", project),
		JSON.stringify({ dependencies: { nuxt: "latest" } }),
	);
	await writeFile(new URL("nuxt.config.ts", project), "export default defineNuxtConfig({});\n");
	if (!cli) return;

	// A fake Nuxt CLI that records its arguments, with npm-style shims for POSIX and Windows.
	const bin = new URL("node_modules/.bin/", project);
	await mkdir(bin, { recursive: true });
	const config = 'export default defineNuxtConfig({ modules: ["@nuxtjs/prismic"] });\n';
	await writeFile(
		new URL("nuxt.mjs", bin),
		'import { appendFileSync, writeFileSync } from "node:fs";\n' +
			'appendFileSync("nuxt-args.txt", process.argv.slice(2).join(" "));\n' +
			(cli.addsModule ? `writeFileSync("nuxt.config.ts", ${JSON.stringify(config)});\n` : "") +
			`process.exitCode = ${cli.exitCode ?? 0};\n`,
	);
	await writeFile(new URL("nuxt", bin), '#!/bin/sh\nexec node "$(dirname "$0")/nuxt.mjs" "$@"\n', {
		mode: 0o755,
	});
	await writeFile(new URL("nuxt.cmd", bin), '@node "%~dp0\\nuxt.mjs" %*\r\n');
}

const NUXT_MODULE_INSTRUCTION = 'add "@nuxtjs/prismic" to modules in nuxt.config';

it(
	"registers the Nuxt module with the Nuxt CLI",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useNuxt(project, { addsModule: true });

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(await readFile(new URL("nuxt-args.txt", project), "utf8")).toBe(
			"module add @nuxtjs/prismic --skipInstall",
		);
		expect(stdout).not.toContain(NUXT_MODULE_INSTRUCTION);
	},
);

it(
	"does not run the Nuxt CLI when the Nuxt module is registered",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useNuxt(project, { addsModule: true });
		await writeFile(
			new URL("nuxt.config.ts", project),
			'export default defineNuxtConfig({ modules: [["@nuxtjs/prismic", { preview: "/preview" }]] });\n',
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("nuxt-args.txt");
		expect(stdout).not.toContain(NUXT_MODULE_INSTRUCTION);
	},
);

it(
	"finds the Nuxt module in a nuxt.config.mjs file",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useNuxt(project, { addsModule: true });
		await rm(new URL("nuxt.config.ts", project));
		await writeFile(
			new URL("nuxt.config.mjs", project),
			'export default defineNuxtConfig({ modules: ["@nuxtjs/prismic"] });\n',
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("nuxt-args.txt");
		expect(stdout).not.toContain(NUXT_MODULE_INSTRUCTION);
	},
);

it(
	"asks for the Nuxt module when the Nuxt CLI exits without adding it",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useNuxt(project, { exitCode: 0 });

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).toHaveFile("nuxt-args.txt");
		expect(stdout).toContain(NUXT_MODULE_INSTRUCTION);
	},
);

it(
	"asks for the Nuxt module when the Nuxt CLI fails",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useNuxt(project, { exitCode: 1 });

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).toHaveFile("nuxt-args.txt");
		expect(stdout).toContain(NUXT_MODULE_INSTRUCTION);
	},
);

it(
	"asks for the Nuxt module when the Nuxt CLI is not installed",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useNuxt(project);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain(NUXT_MODULE_INSTRUCTION);
		await expect(project).toHaveFile("nuxt.config.ts", {
			contains: "export default defineNuxtConfig({});",
		});
	},
);

const NUXT_STARTER_APP_VUE = `<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtWelcome />
  </div>
</template>
`;

async function useNuxtWithAppVue(project: URL, appVue: string) {
	await useNuxt(project);
	await mkdir(new URL("app/", project), { recursive: true });
	await writeFile(new URL("app/app.vue", project), appVue);
}

it("deletes the Nuxt starter app.vue", async ({ expect, project, prismic }) => {
	await useNuxtWithAppVue(project, NUXT_STARTER_APP_VUE);

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).not.toContain("<NuxtPage />");

	await expect(project).not.toHaveFile("app/app.vue");
	await expect(project).not.toHaveFile("app/pages/index.vue");
});

it("keeps a customized Nuxt app.vue", async ({ expect, project, prismic }) => {
	const appVue = "<template>\n  <h1>My site</h1>\n  <NuxtWelcome />\n</template>\n";
	await useNuxtWithAppVue(project, appVue);

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(`add <NuxtPage /> to ${["app", "app.vue"].join(sep)}`);
	expect(stdout).toContain("+     <NuxtPage />");

	expect(await readFile(new URL("app/app.vue", project), "utf8")).toBe(appVue);
	await expect(project).not.toHaveFile("app/pages/index.vue");
});

it("keeps a Nuxt app.vue that renders pages", async ({ expect, project, prismic }) => {
	await useNuxtWithAppVue(project, "<template><NuxtPage /></template>\n");

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).not.toContain("<NuxtPage />");

	await expect(project).toHaveFile("app/app.vue");
});

it("keeps an existing Nuxt home page", async ({ expect, project, prismic }) => {
	await useNuxtWithAppVue(project, NUXT_STARTER_APP_VUE);
	await mkdir(new URL("app/pages/", project), { recursive: true });
	await writeFile(new URL("app/pages/index.vue", project), "<template>Home</template>\n");

	const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);

	await expect(project).not.toHaveFile("app/app.vue");
	expect(await readFile(new URL("app/pages/index.vue", project), "utf8")).toBe(
		"<template>Home</template>\n",
	);
});

it("asks for both the Nuxt module and <NuxtPage />", async ({ expect, project, prismic }) => {
	await useNuxtWithAppVue(project, "<template>\n  <h1>My site</h1>\n</template>\n");

	const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
	expect(exitCode, stderr).toBe(0);
	expect(stdout).toContain(NUXT_MODULE_INSTRUCTION);
	expect(stdout).toContain(`Action required: add <NuxtPage /> to ${["app", "app.vue"].join(sep)}.`);
});

const SVELTEKIT_STARTER_HOME_PAGE =
	'<h1>Welcome to SvelteKit</h1>\n<p>Visit <a href="https://svelte.dev/docs/kit">svelte.dev/docs/kit</a> to read the documentation</p>\n';

it(
	"deletes the SvelteKit starter home page",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+page.svelte", project), SVELTEKIT_STARTER_HOME_PAGE);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("src/routes/+page.svelte");
	},
);

it(
	"asks to delete a changed SvelteKit home page that hides the Prismic home page",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		const homePage = "<h1>My site</h1>\n";
		await mkdir(new URL("src/routes/[[preview=preview]]/", project), { recursive: true });
		await writeFile(new URL("src/routes/+page.svelte", project), homePage);
		await writeFile(new URL("src/routes/[[preview=preview]]/+page.svelte", project), "");

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(await readFile(new URL("src/routes/+page.svelte", project), "utf8")).toBe(homePage);
		expect(stdout).toContain("Action required: delete src/routes/+page.svelte.");
	},
);

it(
	"keeps a changed SvelteKit home page without a Prismic home page",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project);
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+page.svelte", project), "<h1>My site</h1>\n");

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).toHaveFile("src/routes/+page.svelte");
		expect(stdout).not.toContain("delete src/routes/+page.svelte");
	},
);

// SvelteKit 2 projects use their own adapter, which copies this setup logic.

it(
	"deletes the SvelteKit starter home page in a SvelteKit 2 project",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project, "^2.27.0");
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(new URL("src/routes/+page.svelte", project), SVELTEKIT_STARTER_HOME_PAGE);

		const { stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("src/routes/+page.svelte");
	},
);

it(
	"asks to delete a changed home page in a SvelteKit 2 project",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project, "^2.27.0");
		await mkdir(new URL("src/routes/[[preview=preview]]/", project), { recursive: true });
		await writeFile(new URL("src/routes/+page.svelte", project), "<h1>My site</h1>\n");
		await writeFile(new URL("src/routes/[[preview=preview]]/+page.svelte", project), "");

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).toContain("Action required: delete src/routes/+page.svelte.");
	},
);

it(
	"does not generate a SvelteKit 2 layout next to a server layout without the repository name",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project, "^2.27.0");
		await mkdir(new URL("src/routes/", project), { recursive: true });
		await writeFile(
			new URL("src/routes/+layout.server.js", project),
			'export const load = () => ({ user: "x" });',
		);

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		await expect(project).not.toHaveFile("src/routes/+layout.svelte");
		expect(stdout).toContain("Return repositoryName from load in src/routes/+layout.server.js");
		expect(stdout).toContain('import { repositoryName } from "$lib/prismicio";');
	},
);

it(
	"does not ask for the Prismic environment variable in a SvelteKit 2 project with its own src/env",
	{ timeout: 30_000 },
	async ({ expect, project, prismic }) => {
		await useSvelteKit(project, "^2.27.0");
		await mkdir(new URL("src/", project), { recursive: true });
		await writeFile(new URL("src/env.ts", project), "export const apiKey = process.env.API_KEY;\n");

		const { stdout, stderr, exitCode } = await prismic("gen", ["setup", "--no-install"]);
		expect(exitCode, stderr).toBe(0);
		expect(stdout).not.toContain("PUBLIC_PRISMIC_ENVIRONMENT");
	},
);

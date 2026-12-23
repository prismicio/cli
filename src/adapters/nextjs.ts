import { readFile, rm } from "node:fs/promises";
import { posix, relative } from "node:path";
import { fileURLToPath } from "node:url";

import type { DynamicCustomTypeModel, SharedSliceModel } from "@prismicio/types-internal";
import { pascalCase } from "change-case";
import { glob } from "tinyglobby";

import {
	Adapter,
	checkSourceContains,
	getJsFileExtension,
	type PageFile,
	writeFileIfMissing,
} from ".";
import { getHost } from "../auth";
import { DEFAULT_PRISMIC_HOST } from "../env";
import { exists, writeFileRecursive } from "../lib/file";
import { addDependencies, getInstalledMajor, getNpmPackageVersion } from "../lib/packageJson";
import { dedent, formatObjectKey } from "../lib/string";
import { checkIsTypeScriptProject, findProjectRoot } from "../project";
import {
	exitPreviewRouteTemplate,
	loadingTemplate,
	pageTemplate,
	previewRouteTemplate,
	prismicIOFileTemplate,
	revalidateRouteTemplate,
	sliceSimulatorPageTemplate,
	sliceTemplate,
} from "./nextjs.templates";

export class NextJsAdapter extends Adapter {
	readonly id = "next";

	readonly environmentEnvVarName = "NEXT_PUBLIC_PRISMIC_ENVIRONMENT";

	readonly localPreviewConfig = {
		name: "Development",
		websiteURL: "http://localhost:3000",
		resolverPath: "/api/preview",
	};

	async setupProject(): Promise<void> {
		await addDependencies({
			"@prismicio/client": `^${await getNpmPackageVersion("@prismicio/client")}`,
			"@prismicio/react": `^${await getNpmPackageVersion("@prismicio/react")}`,
			"@prismicio/next": `^${await getNpmPackageVersion("@prismicio/next")}`,
		});

		const sourceRoot = await getSourceRoot();
		const extension = await getJsFileExtension();
		const typescript = await checkIsTypeScriptProject();
		const appRouter = await checkUsesAppRouter();
		const cacheComponents = await checkUsesCacheComponents();
		const supportsCacheLife = (await getInstalledMajor("next")) >= 16;

		await writeFileIfMissing(
			new URL(`prismicio.${extension}`, sourceRoot),
			prismicIOFileTemplate({
				typescript,
				appRouter,
				cacheComponents,
				hasSrcDirectory: await checkHasSrc(),
				host: await getHost(),
			}),
		);
		const sliceSimulatorPath = new URL(
			appRouter ? `app/slice-simulator/page.${extension}x` : `pages/slice-simulator.${extension}x`,
			sourceRoot,
		);
		const [sliceLibrary] = await this.getSliceLibraries();
		await writeFileIfMissing(
			sliceSimulatorPath,
			sliceSimulatorPageTemplate({
				typescript,
				appRouter,
				slicesImportPath: posix.relative(
					new URL(".", sliceSimulatorPath).pathname,
					sliceLibrary.pathname,
				),
			}),
		);
		if (cacheComponents) {
			await writeFileIfMissing(
				new URL(`app/slice-simulator/loading.${extension}x`, sourceRoot),
				loadingTemplate(),
			);
		}
		await writeFileIfMissing(
			new URL(
				appRouter ? `app/api/preview/route.${extension}` : `pages/api/preview.${extension}`,
				sourceRoot,
			),
			previewRouteTemplate({ typescript, appRouter }),
		);
		await writeFileIfMissing(
			new URL(
				appRouter
					? `app/api/exit-preview/route.${extension}`
					: `pages/api/exit-preview.${extension}`,
				sourceRoot,
			),
			exitPreviewRouteTemplate({ typescript, appRouter }),
		);
		if (appRouter) {
			await writeFileIfMissing(
				new URL(`app/api/revalidate/route.${extension}`, sourceRoot),
				revalidateRouteTemplate({ supportsCacheLife, cacheComponents, typescript }),
			);
		}
		await deleteStarterHomePage();
	}

	async getSetupInstructions(): Promise<string | undefined> {
		if (await checkSourceContains("PrismicPreview")) return;

		const sourceDirectory = (await checkHasSrc()) ? "src/" : "";
		const host = await getHost();
		const hostProp = host === DEFAULT_PRISMIC_HOST ? "" : ` host="${host}"`;
		const extension = `${await getJsFileExtension()}x`;

		if (await checkUsesAppRouter()) {
			return dedent`
				Action required: add <PrismicPreview> to your root layout.

				Previews do not work until you do this, and the CLI cannot edit your
				layout for you. Make the change now.

				Add the lines marked + to ${sourceDirectory}app/layout.${extension}:

				+ import { PrismicPreview } from "@prismicio/next";
				+ import { repositoryName } from "@/prismicio";

				  export default function RootLayout({ children }) {
				    return (
				      <html lang="en">
				        <body>{children}</body>
				+       <PrismicPreview repositoryName={repositoryName}${hostProp} />
				      </html>
				    );
				  }

				Run \`prismic docs view nextjs\` for details.
			`;
		}

		return dedent`
			Action required: add <PrismicPreview> to your app.

			Previews do not work until you do this, and the CLI cannot edit your app
			for you. Make the change now.

			Add the lines marked + to ${sourceDirectory}pages/_app.${extension}:

			+ import { PrismicPreview } from "@prismicio/next/pages";
			+ import { repositoryName } from "@/prismicio";

			  export default function App({ Component, pageProps }) {
			    return (
			+     <>
			        <Component {...pageProps} />
			+       <PrismicPreview repositoryName={repositoryName}${hostProp} />
			+     </>
			    );
			  }

			Run \`prismic docs view nextjs\` for details.
		`;
	}

	async createSliceIndexFile(library: URL): Promise<void> {
		const slices = (await this.getSlices()).filter((slice) => slice.library.href === library.href);
		const imports = slices.map((slice) => {
			const relativeDirectory = relative(fileURLToPath(library), fileURLToPath(slice.directory));
			return `import ${pascalCase(slice.model.name)} from "./${relativeDirectory}";`;
		});
		const componentLines = slices.map(
			(slice) => `${formatObjectKey(slice.model.id)}: ${pascalCase(slice.model.name)}`,
		);
		const contents = dedent`
			// Code generated by Prismic. DO NOT EDIT.

			${imports.join("\n")}

			export const components = {
				${componentLines.join(",\n")}
			};
		`;
		await writeFileRecursive(new URL(`index.${await getJsFileExtension()}`, library), contents);
	}

	protected async getDefaultSliceLibrary(): Promise<URL> {
		const srcSlices = new URL("src/slices/", await findProjectRoot());
		if (await exists(srcSlices)) return srcSlices;
		return new URL("slices/", await getSourceRoot());
	}

	protected async createSliceComponent(model: SharedSliceModel, directory: URL): Promise<void> {
		const contents = sliceTemplate({
			name: model.name,
			id: model.id,
			typescript: await checkIsTypeScriptProject(),
		});
		await writeFileRecursive(new URL(`index.${await getJsFileExtension()}x`, directory), contents);
	}

	protected async getPageFiles(
		model: DynamicCustomTypeModel,
		routePath: string,
	): Promise<PageFile[]> {
		const sourceRoot = await getSourceRoot();
		const extension = `${await getJsFileExtension()}x`;
		const basename = (await checkUsesAppRouter())
			? posix.join("app", routePath, "page")
			: `pages/${routePath || "index"}`;
		const files = await glob("{app/**/page,pages/**/*}.{js,jsx,ts,tsx}", { cwd: sourceRoot });
		const existing =
			files.find((file) => file.replace(/\.\w+$/, "") === basename) ??
			files.find((file) => servesSamePage(file, basename));
		const file = existing ?? `${basename}.${extension}`;
		const appRouter = file.startsWith("app/");
		const typescript = await checkIsTypeScriptProject();
		const cacheComponents = await checkUsesCacheComponents();
		return [
			{
				path: new URL(file, sourceRoot),
				contents: pageTemplate({ model, routePath, typescript, appRouter, cacheComponents }),
			},
		];
	}
}

// A create-next-app home page keeps these lines and imports until someone builds on it.
const STARTER_HOME_PAGE =
	/get started by editing|to get started, edit the|<main>\s*<div>hello world!<\/div>\s*<\/main>/i;
const STARTER_IMPORTS = [
	"next/head",
	"next/image",
	"next/font/google",
	"next/font/local",
	"./page.module.css",
	"@/styles/Home.module.css",
];

async function deleteStarterHomePage(): Promise<void> {
	const sourceRoot = await getSourceRoot();
	const basename = (await checkUsesAppRouter()) ? "app/page" : "pages/index";
	for (const extension of ["js", "jsx", "ts", "tsx"]) {
		const path = new URL(`${basename}.${extension}`, sourceRoot);
		const contents = await readFile(path, "utf8").catch(() => "");
		const imports = [...contents.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map(
			([, from]) => from,
		);
		if (
			STARTER_HOME_PAGE.test(contents) &&
			imports.every((from) => STARTER_IMPORTS.includes(from))
		) {
			await rm(path);
		}
	}
}

// Next.js ignores route groups and parameter names, so app/(site)/[slug]/page.js
// clashes with app/[uid]/page.tsx. An optional catch-all also serves its parent.
// The app and pages folders can be used together, and share their addresses.
function servesSamePage(file: string, basename: string): boolean {
	const page = file.replace(/\.\w+$/, "").replace(/\([^/]+\)\//g, "");
	const parent = page.replace(/\[\[[^/]+\]\]\/?/, "");
	const getAddress = (path: string) =>
		path
			.replace(/^app(\/.*)page$|^pages/, "$1")
			.replace(/\[[^/]+\]/g, "[]")
			.replace(/\/(index)?$/, "");
	return [page, parent].map(getAddress).includes(getAddress(basename));
}

async function checkUsesAppRouter(): Promise<boolean> {
	return exists(new URL("app/", await getSourceRoot()));
}

async function checkUsesCacheComponents(): Promise<boolean> {
	if (!(await checkUsesAppRouter())) return false;
	const projectRoot = await findProjectRoot();
	for (const extension of ["ts", "mjs", "js"]) {
		const path = new URL(`next.config.${extension}`, projectRoot);
		const contents = await readFile(path, "utf8").catch(() => "");
		if (/cacheComponents\s*:\s*true/.test(contents)) return true;
	}
	return false;
}

async function getSourceRoot(): Promise<URL> {
	const projectRoot = await findProjectRoot();
	return (await checkHasSrc()) ? new URL("src/", projectRoot) : projectRoot;
}

async function checkHasSrc(): Promise<boolean> {
	const projectRoot = await findProjectRoot();
	// Next.js looks for app/ and pages/ at the project root before src/.
	if (await exists(new URL("app/", projectRoot))) return false;
	if (await exists(new URL("pages/", projectRoot))) return false;
	return exists(new URL("src/", projectRoot));
}

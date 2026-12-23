import type { DynamicCustomTypeModel } from "@prismicio/types-internal";
import { pascalCase } from "change-case";

import { DEFAULT_PRISMIC_HOST } from "../env";
import { dedent } from "../lib/string";

const SLICE_MARKUP = dedent`
	return (
		<section
			data-slice-type={slice.slice_type}
			data-slice-variation={slice.variation}
		>
			Placeholder component for {slice.slice_type} (variation: {slice.variation}) slices.
			<br />
			<strong>You can edit this slice directly in your code editor.</strong>
		</section>
	)
`;

export function sliceTemplate({
	name,
	id,
	typescript,
}: {
	name: string;
	id: string;
	typescript: boolean;
}): string {
	const pascalName = pascalCase(name);
	const pascalId = pascalCase(id);

	const TS = dedent`
		import { FC } from "react";
		import { Content } from "@prismicio/client";
		import { SliceComponentProps } from "@prismicio/react";

		/**
		 * Props for \`${pascalName}\`.
		 */
		export type ${pascalName}Props = SliceComponentProps<Content.${pascalId}Slice>;

		/**
		 * Component for "${name}" Slices.
		 */
		const ${pascalName}: FC<${pascalName}Props> = ({ slice }) => {
			${SLICE_MARKUP}
		};

		export default ${pascalName}
	`;

	const JS = dedent`
		/**
		 * @typedef {import("@prismicio/client").Content.${pascalId}Slice} ${pascalName}Slice
		 * @typedef {import("@prismicio/react").SliceComponentProps<${pascalName}Slice>} ${pascalName}Props
		 * @type {import("react").FC<${pascalName}Props>}
		 */
		const ${pascalName} = ({ slice }) => {
			${SLICE_MARKUP}
		};

		export default ${pascalName};
	`;

	return typescript ? TS : JS;
}

export function pageTemplate({
	model,
	routePath,
	typescript,
	appRouter,
	cacheComponents,
}: {
	model: DynamicCustomTypeModel;
	routePath: string;
	typescript: boolean;
	appRouter: boolean;
	cacheComponents: boolean;
}): string {
	if (cacheComponents) {
		if (model.repeatable) {
			if (typescript) {
				return dedent`
					import { cacheLife } from "next/cache";
					import { notFound } from "next/navigation";
					import { SliceZone } from "@prismicio/react";
					import { cacheTagPrismicPages, getPreviewRef } from "@prismicio/next";
					import { createClient } from "@/prismicio";
					import { components } from "@/slices";

					export default async function Page({ params }: PageProps<"/${routePath}">) {
						const { uid } = await params;
						const page = await getPage(uid, await getPreviewRef());

						return <SliceZone slices={page.data.slices} components={components} />;
					}

					export async function generateStaticParams() {
						const client = createClient();
						const pages = await client.getAllByType("${model.id}");

						// Next.js needs at least one page to build. This fake one shows the 404 page.
						if (pages.length === 0) return [{ uid: "__placeholder__" }];

						return pages.map((page) => ({ uid: page.uid }));
					}

					async function getPage(uid: string, ref?: string) {
						"use cache";
						cacheLife("max");
						const client = createClient();
						const page = await client.getByUID("${model.id}", uid, { ref }).catch(() => notFound());
						cacheTagPrismicPages([page]);
						return page;
					}
				`;
			}

			return dedent`
				import { cacheLife } from "next/cache";
				import { notFound } from "next/navigation";
				import { SliceZone } from "@prismicio/react";
				import { cacheTagPrismicPages, getPreviewRef } from "@prismicio/next";
				import { createClient } from "@/prismicio";
				import { components } from "@/slices";

				/**
				 * @type {PageProps<"/${routePath}">}
				 */
				export default async function Page({ params }) {
					const { uid } = await params;
					const page = await getPage(uid, await getPreviewRef());

					return <SliceZone slices={page.data.slices} components={components} />;
				}

				export async function generateStaticParams() {
					const client = createClient();
					const pages = await client.getAllByType("${model.id}");

					// Next.js needs at least one page to build. This fake one shows the 404 page.
					if (pages.length === 0) return [{ uid: "__placeholder__" }];

					return pages.map((page) => ({ uid: page.uid }));
				}

				/**
				 * @param {string} uid
				 * @param {string} [ref]
				 */
				async function getPage(uid, ref) {
					"use cache";
					cacheLife("max");
					const client = createClient();
					const page = await client.getByUID("${model.id}", uid, { ref }).catch(() => notFound());
					cacheTagPrismicPages([page]);
					return page;
				}
			`;
		}

		if (typescript) {
			return dedent`
				import { cacheLife } from "next/cache";
				import { notFound } from "next/navigation";
				import { SliceZone } from "@prismicio/react";
				import { cacheTagPrismicPages, getPreviewRef } from "@prismicio/next";
				import { createClient } from "@/prismicio";
				import { components } from "@/slices";

				export default async function Page() {
					const page = await getPage(await getPreviewRef());

					return <SliceZone slices={page.data.slices} components={components} />;
				}

				async function getPage(ref?: string) {
					"use cache";
					cacheLife("max");
					const client = createClient();
					const page = await client.getSingle("${model.id}", { ref }).catch(() => notFound());
					cacheTagPrismicPages([page]);
					return page;
				}
			`;
		}

		return dedent`
			import { cacheLife } from "next/cache";
			import { notFound } from "next/navigation";
			import { SliceZone } from "@prismicio/react";
			import { cacheTagPrismicPages, getPreviewRef } from "@prismicio/next";
			import { createClient } from "@/prismicio";
			import { components } from "@/slices";

			export default async function Page() {
				const page = await getPage(await getPreviewRef());

				return <SliceZone slices={page.data.slices} components={components} />;
			}

			/**
			 * @param {string} [ref]
			 */
			async function getPage(ref) {
				"use cache";
				cacheLife("max");
				const client = createClient();
				const page = await client.getSingle("${model.id}", { ref }).catch(() => notFound());
				cacheTagPrismicPages([page]);
				return page;
			}
		`;
	}

	if (appRouter) {
		if (model.repeatable) {
			if (typescript) {
				return dedent`
					import { SliceZone } from "@prismicio/react";
					import { createClient } from "@/prismicio";
					import { components } from "@/slices";

					export default async function Page({ params }: PageProps<"/${routePath}">) {
						const { uid } = await params;
						const client = createClient();
						const page = await client.getByUID("${model.id}", uid);

						return <SliceZone slices={page.data.slices} components={components} />;
					}
				`;
			}

			return dedent`
				import { SliceZone } from "@prismicio/react";
				import { createClient } from "@/prismicio";
				import { components } from "@/slices";

				/**
				 * @type {PageProps<"/${routePath}">}
				 */
				export default async function Page({ params }) {
					const { uid } = await params;
					const client = createClient();
					const page = await client.getByUID("${model.id}", uid);

					return <SliceZone slices={page.data.slices} components={components} />;
				}
			`;
		}

		return dedent`
			import { SliceZone } from "@prismicio/react";
			import { createClient } from "@/prismicio";
			import { components } from "@/slices";

			export default async function Page() {
				const client = createClient();
				const page = await client.getSingle("${model.id}");

				return <SliceZone slices={page.data.slices} components={components} />;
			}
		`;
	}

	if (model.repeatable) {
		if (typescript) {
			return dedent`
				import type { InferGetStaticPropsType, GetStaticPropsContext } from "next";
				import { SliceZone } from "@prismicio/react";
				import { createClient } from "@/prismicio";
				import { components } from "@/slices";

				type Params = { uid: string };

				export async function getStaticProps({ params, previewData }: GetStaticPropsContext<Params>) {
					const client = createClient({ previewData });
					const page = await client.getByUID("${model.id}", params.uid);

					return { props: { page } };
				}

				export default function Page({ page }: InferGetStaticPropsType<typeof getStaticProps>) {
					return <SliceZone slices={page.data.slices} components={components} />;
				}

				export async function getStaticPaths() {
					const client = createClient();
					const pages = await client.getAllByType("${model.id}");

					return {
						paths: pages.map((page) => ({ params: { uid: page.uid } })),
						fallback: false,
					};
				}
			`;
		}

		return dedent`
			import { SliceZone } from "@prismicio/react";
			import { createClient } from "@/prismicio";
			import { components } from "@/slices";

			/**
			 * @param {import("next").InferGetStaticPropsType<typeof getStaticProps>} props
			 */
			export default function Page({ page }) {
				return <SliceZone slices={page.data.slices} components={components} />;
			}

			export async function getStaticProps({ params, previewData }) {
				const client = createClient({ previewData });
				const page = await client.getByUID("${model.id}", params.uid);

				return { props: { page } };
			}

			export async function getStaticPaths() {
				const client = createClient();
				const pages = await client.getAllByType("${model.id}");

				return {
					paths: pages.map((page) => ({ params: { uid: page.uid } })),
					fallback: false,
				};
			}
		`;
	}

	if (typescript) {
		return dedent`
			import type { InferGetStaticPropsType, GetStaticPropsContext } from "next";
			import { SliceZone } from "@prismicio/react";
			import { createClient } from "@/prismicio";
			import { components } from "@/slices";

			export async function getStaticProps({ previewData }: GetStaticPropsContext) {
				const client = createClient({ previewData });
				const page = await client.getSingle("${model.id}");

				return { props: { page } };
			}

			export default function Page({ page }: InferGetStaticPropsType<typeof getStaticProps>) {
				return <SliceZone slices={page.data.slices} components={components} />;
			}
		`;
	}

	return dedent`
		import { SliceZone } from "@prismicio/react";
		import { createClient } from "@/prismicio";
		import { components } from "@/slices";

		/**
		 * @param {import("next").InferGetStaticPropsType<typeof getStaticProps>} props
		 */
		export default function Page({ page }) {
			return <SliceZone slices={page.data.slices} components={components} />;
		}

		export async function getStaticProps({ previewData }) {
			const client = createClient({ previewData });
			const page = await client.getSingle("${model.id}");

			return { props: { page } };
		}
	`;
}

export function prismicIOFileTemplate({
	typescript,
	appRouter,
	cacheComponents,
	hasSrcDirectory,
	host,
}: {
	typescript: boolean;
	appRouter: boolean;
	cacheComponents: boolean;
	hasSrcDirectory: boolean;
	host: string;
}): string {
	const configImportPath = `${hasSrcDirectory ? ".." : "."}/prismic.config.json`;
	const clientOptions =
		host === DEFAULT_PRISMIC_HOST
			? "routes: prismicConfig.routes,"
			: dedent`
				host: "${host}",
				routes: prismicConfig.routes,
			`;

	let importsContents: string;
	let createClientContents: string;

	if (appRouter && cacheComponents && typescript) {
		importsContents = dedent`
			import {
				createClient as baseCreateClient,
				type ClientConfig,
			} from "@prismicio/client";
			import prismicConfig from "${configImportPath}";
		`;

		createClientContents = dedent`
			/**
			 * Creates a Prismic client for the project's repository. The client is used to
			 * query content from the Prismic API.
			 *
			 * @param config - Configuration for the Prismic client.
			 */
			export const createClient = (config: ClientConfig = {}) => {
				return baseCreateClient(repositoryName, {
					${clientOptions}
					...config,
				});
			};
		`;
	} else if (appRouter && cacheComponents) {
		importsContents = dedent`
			import { createClient as baseCreateClient } from "@prismicio/client";
			import prismicConfig from "${configImportPath}";
		`;

		createClientContents = dedent`
			/**
			 * Creates a Prismic client for the project's repository. The client is used to
			 * query content from the Prismic API.
			 *
			 * @param {import("@prismicio/client").ClientConfig} config - Configuration for the Prismic client.
			 */
			export const createClient = (config = {}) => {
				return baseCreateClient(repositoryName, {
					${clientOptions}
					...config,
				});
			};
		`;
	} else if (appRouter && typescript) {
		importsContents = dedent`
			import {
				createClient as baseCreateClient,
				type ClientConfig,
			} from "@prismicio/client";
			import { enableAutoPreviews } from "@prismicio/next";
			import prismicConfig from "${configImportPath}";
		`;

		createClientContents = dedent`
			/**
			 * Creates a Prismic client for the project's repository. The client is used to
			 * query content from the Prismic API.
			 *
			 * @param config - Configuration for the Prismic client.
			 */
			export const createClient = (config: ClientConfig = {}) => {
				const client = baseCreateClient(repositoryName, {
					${clientOptions}
					fetchOptions:
						process.env.NODE_ENV === 'production'
							? { next: { tags: ['prismic'] }, cache: 'force-cache' }
							: { next: { revalidate: 5 } },
					...config,
				});

				enableAutoPreviews({ client });

				return client;
			};
		`;
	} else if (appRouter) {
		importsContents = dedent`
			import { createClient as baseCreateClient } from "@prismicio/client";
			import { enableAutoPreviews } from "@prismicio/next";
			import prismicConfig from "${configImportPath}";
		`;

		createClientContents = dedent`
			/**
			 * Creates a Prismic client for the project's repository. The client is used to
			 * query content from the Prismic API.
			 *
			 * @param {import("@prismicio/client").ClientConfig} config - Configuration for the Prismic client.
			 */
			export const createClient = (config = {}) => {
				const client = baseCreateClient(repositoryName, {
					${clientOptions}
					fetchOptions:
						process.env.NODE_ENV === 'production'
							? { next: { tags: ['prismic'] }, cache: 'force-cache' }
							: { next: { revalidate: 5 } },
					...config,
				});

				enableAutoPreviews({ client });

				return client;
			};
		`;
	} else if (typescript) {
		importsContents = dedent`
			import { createClient as baseCreateClient } from "@prismicio/client";
			import { enableAutoPreviews, type CreateClientConfig } from "@prismicio/next/pages";
			import prismicConfig from "${configImportPath}";
		`;

		createClientContents = dedent`
			/**
			 * Creates a Prismic client for the project's repository. The client is used to
			 * query content from the Prismic API.
			 *
			 * @param config - Configuration for the Prismic client.
			 */
			export const createClient = ({ previewData, req, ...config }: CreateClientConfig = {}) => {
				const client = baseCreateClient(repositoryName, {
					${clientOptions}
					...config,
				});

				enableAutoPreviews({ client, previewData, req });

				return client;
			};
		`;
	} else {
		importsContents = dedent`
			import { createClient as baseCreateClient } from "@prismicio/client";
			import { enableAutoPreviews } from "@prismicio/next/pages";
			import prismicConfig from "${configImportPath}";
		`;

		createClientContents = dedent`
			/**
			 * Creates a Prismic client for the project's repository. The client is used to
			 * query content from the Prismic API.
			 *
			 * @param {import("@prismicio/next/pages").CreateClientConfig} config - Configuration for the Prismic client.
			 */
			export const createClient = ({ previewData, req, ...config } = {}) => {
				const client = baseCreateClient(repositoryName, {
					${clientOptions}
					...config,
				});

				enableAutoPreviews({ client, previewData, req });

				return client;
			};
		`;
	}

	return dedent`
		${importsContents}

		/**
		 * The project's Prismic repository name.
		 */
		export const repositoryName =
			process.env.NEXT_PUBLIC_PRISMIC_ENVIRONMENT || prismicConfig.repositoryName;

		${createClientContents}
	`;
}

export function loadingTemplate(): string {
	return dedent`
		export default function Loading() {
			return null;
		}
	`;
}

export function sliceSimulatorPageTemplate({
	typescript,
	appRouter,
	slicesImportPath,
}: {
	typescript: boolean;
	appRouter: boolean;
	slicesImportPath: string;
}): string {
	const appTS = dedent`
		import { SliceSimulator, SliceSimulatorParams, getSlices } from "@prismicio/next";
		import { SliceZone } from "@prismicio/react";

		import { components } from "${slicesImportPath}";

		export default async function SliceSimulatorPage({
			searchParams,
		}: SliceSimulatorParams) {
			const { state } = await searchParams
			const slices = getSlices(state);

			return (
				<SliceSimulator>
					<SliceZone slices={slices} components={components} />
				</SliceSimulator>
			);
		}
	`;

	const appJS = dedent`
		import { SliceSimulator, getSlices } from "@prismicio/next";
		import { SliceZone } from "@prismicio/react";

		import { components } from "${slicesImportPath}";

		export default async function SliceSimulatorPage({ searchParams }) {
			const { state } = await searchParams
			const slices = getSlices(state);

			return (
				<SliceSimulator>
					<SliceZone slices={slices} components={components} />
				</SliceSimulator>
			);
		}
	`;

	const pages = dedent`
		import { SliceSimulator } from "@prismicio/next/pages";
		import { SliceZone } from "@prismicio/react";

		import { components } from "${slicesImportPath}";

		export default function SliceSimulatorPage() {
			return (
				<SliceSimulator
					sliceZone={(props) => <SliceZone {...props} components={components} />}
				/>
			);
		}
	`;

	if (!appRouter) return pages;
	return typescript ? appTS : appJS;
}

export function previewRouteTemplate({
	typescript,
	appRouter,
}: {
	typescript: boolean;
	appRouter: boolean;
}): string {
	const appTS = dedent`
		import { NextRequest } from "next/server";
		import { redirectToPreviewURL } from "@prismicio/next";

		import { createClient } from "../../../prismicio";

		export async function GET(request: NextRequest) {
			const client = createClient();

			return await redirectToPreviewURL({ client, request });
		}
	`;

	const appJS = dedent`
		import { redirectToPreviewURL } from "@prismicio/next";

		import { createClient } from "../../../prismicio";

		export async function GET(request) {
			const client = createClient();

			return await redirectToPreviewURL({ client, request });
		}
	`;

	const pagesTS = dedent`
		import { NextApiRequest, NextApiResponse } from "next";
		import { setPreviewData, redirectToPreviewURL } from "@prismicio/next/pages";

		import { createClient } from "../../prismicio";

		export default async function handler(req: NextApiRequest, res: NextApiResponse) {
			const client = createClient({ req });

			setPreviewData({ req, res });

			return await redirectToPreviewURL({ req, res, client });
		};
	`;

	const pagesJS = dedent`
		import { setPreviewData, redirectToPreviewURL } from "@prismicio/next/pages";

		import { createClient } from "../../prismicio";

		export default async function handler(req, res) {
			const client = createClient({ req });

			setPreviewData({ req, res });

			return await redirectToPreviewURL({ req, res, client });
		};
	`;

	if (appRouter) return typescript ? appTS : appJS;
	return typescript ? pagesTS : pagesJS;
}

export function exitPreviewRouteTemplate({
	typescript,
	appRouter,
}: {
	typescript: boolean;
	appRouter: boolean;
}): string {
	const app = dedent`
		import { exitPreview } from "@prismicio/next";

		export function GET() {
			return exitPreview();
		}
	`;

	const pagesTS = dedent`
		import { NextApiRequest, NextApiResponse } from "next";
		import { exitPreview } from "@prismicio/next/pages";

		export default function handler(req: NextApiRequest, res: NextApiResponse) {
			return exitPreview({ req, res });
		}
	`;

	const pagesJS = dedent`
		import { exitPreview } from "@prismicio/next/pages";

		export default function handler(req, res) {
			return exitPreview({ req, res });
		}
	`;

	if (appRouter) return app;
	return typescript ? pagesTS : pagesJS;
}

export function revalidateRouteTemplate({
	supportsCacheLife,
	cacheComponents,
	typescript,
}: {
	supportsCacheLife: boolean;
	cacheComponents: boolean;
	typescript: boolean;
}): string {
	if (cacheComponents) {
		return dedent`
			import { NextResponse } from "next/server";
			import { revalidatePrismicPages } from "@prismicio/next";

			export async function POST(request${typescript ? ": Request" : ""}) {
				const body = await request.json();
				if (body.type === "api-update") revalidatePrismicPages(body.documents);

				return NextResponse.json({ revalidated: true, now: Date.now() });
			}
		`;
	}

	return dedent`
		import { NextResponse } from "next/server";
		import { revalidateTag } from "next/cache";

		export async function POST() {
			revalidateTag("prismic"${supportsCacheLife ? ', "max"' : ""});

			return NextResponse.json({ revalidated: true, now: Date.now() });
		}
	`;
}

export function getStarterOrigin(previewUrl: string): string | undefined {
	return /^(https:\/\/prismic-starter-next-[^/]+\.vercel\.app)\//.exec(previewUrl)?.[1];
}

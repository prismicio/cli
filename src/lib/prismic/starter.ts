export function getStarterOrigin(previewUrl: string): string | undefined {
	return /^(https:\/\/prismic-starter-next-[0-9a-f]+\.vercel\.app)\//.exec(previewUrl)?.[1];
}

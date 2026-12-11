import { getAdapter } from "../adapters";
import { checkGuest, formatGuest, getGuest, getHost, getToken } from "../auth";
import { createCommand, type CommandConfig } from "../lib/command";
import { hasChanges } from "../lib/diff";
import { getDirtyPaths, getGitRoot } from "../lib/git";
import { validateToken } from "../lib/prismic/client";
import {
	diffModels,
	getLegacySlices,
	getRemoteModels,
	type ModelsDiff,
} from "../lib/prismic/models";
import { isDescendant, relativePathname } from "../lib/url";
import { findProjectRoot, getRepositoryName } from "../project";

const config = {
	name: "prismic status",
	description: `
		Show local vs remote model differences.

		Reports what would be pushed to or pulled from Prismic, plus any local
		model files with uncommitted git changes.
	`,
	options: {
		repo: { type: "string", short: "r", description: "Repository or environment domain" },
		env: {
			type: "string",
			short: "e",
			description: "Alias for --repo",
			deprecated: "Use `prismic env` or --repo instead.",
		},
	},
} satisfies CommandConfig;

export default createCommand(config, async ({ values }) => {
	const adapter = await getAdapter();

	const repositoryName = await getRepositoryName();
	const activeEnvironment = await adapter.getEnvironment();
	const { env, repo = env ?? activeEnvironment ?? repositoryName } = values;

	const host = await getHost();
	const guest = await getGuest();
	if (guest) await checkGuest();
	// A disabled guest account still shows the local changes.
	const token = guest && guest.disablesAt <= Date.now() ? undefined : await getToken();
	const projectRoot = await findProjectRoot();

	const [gitRoot, customTypeLibraries, sliceLibraries, local] = await Promise.all([
		getGitRoot(projectRoot),
		adapter.getCustomTypeLibraries(),
		adapter.getSliceLibraries(),
		adapter.getModels(),
	]);

	let authenticatedAs = guest && formatGuest(guest);
	let diff: ModelsDiff | undefined;
	if (token) {
		const [session, remote] = await Promise.all([
			validateToken(token, { host }),
			getRemoteModels({ repo, getToken, host }),
		]);
		authenticatedAs ??=
			session.type === "USER"
				? session.email
				: `${session.appName} (Write API token for ${session.domain})`;
		diff = diffModels(local, remote);
	}

	let dirtyModelFiles: string[] = [];
	if (gitRoot) {
		const dirtyPaths = await getDirtyPaths(gitRoot);
		dirtyModelFiles = dirtyPaths
			.filter(
				(path) =>
					(path.pathname.endsWith(".json") &&
						sliceLibraries.some((lib) => isDescendant(lib, path))) ||
					(path.pathname.endsWith(".json") &&
						customTypeLibraries.some((lib) => isDescendant(lib, path))),
			)
			.map((path) => relativePathname(projectRoot, path));
	}

	console.info(`Repository: ${repositoryName}`);
	if (repo !== repositoryName) {
		console.info(`Environment: ${repo}`);
	}
	if (authenticatedAs) {
		console.info(`Authenticated as: ${authenticatedAs}`);
	} else {
		console.info("Not logged in — log in with `prismic login` to compare with remote.");
	}

	const legacySliceCount = getLegacySlices(local.customTypes).length;
	if (legacySliceCount > 0) {
		console.info(
			`\n${legacySliceCount} legacy ${legacySliceCount === 1 ? "slice needs" : "slices need"} upgrading. Run \`prismic slice list --legacy\`.`,
		);
	}

	const inSync = diff !== undefined && !hasChanges(diff.customTypes) && !hasChanges(diff.slices);

	if (inSync && dirtyModelFiles.length === 0) {
		console.info("");
		console.info("Already up to date.");
		return;
	}

	if (diff) {
		const sections: string[][] = [];
		const onlyLocal = [
			...diff.customTypes.insert.map((m) => `  ${m.id} (custom type)`),
			...diff.slices.insert.map((m) => `  ${m.id} (slice)`),
		];
		if (onlyLocal.length > 0) sections.push(["Local-only:", ...onlyLocal]);
		const onlyRemote = [
			...diff.customTypes.delete.map((m) => `  ${m.id} (custom type)`),
			...diff.slices.delete.map((m) => `  ${m.id} (slice)`),
		];
		if (onlyRemote.length > 0) sections.push(["Remote-only:", ...onlyRemote]);
		const differ = [
			...diff.customTypes.update.map((m) => `  ${m.id} (custom type)`),
			...diff.slices.update.map((m) => `  ${m.id} (slice)`),
		];
		if (differ.length > 0) sections.push(["Differ:", ...differ]);
		for (const lines of sections) {
			console.info("");
			for (const line of lines) console.info(line);
		}
	}

	const next: string[] = [];
	if (dirtyModelFiles.length > 0) {
		console.info("");
		console.info(
			inSync
				? "Local model files have uncommitted changes. Commit them with the code that uses them."
				: "Local model files have uncommitted changes, so local is newer. Push them, and commit them with the code that uses them.",
		);
	}
	if (diff && !inSync) {
		const pushI = diff.customTypes.insert.length + diff.slices.insert.length;
		const pushU = diff.customTypes.update.length + diff.slices.update.length;
		const pushD = diff.customTypes.delete.length + diff.slices.delete.length;
		next.push(
			`prismic push  # make Prismic match local: creates ${pushI}, updates ${pushU}, deletes ${pushD}`,
		);
		if (dirtyModelFiles.length === 0) {
			next.push(
				`prismic pull  # discard local changes to match Prismic: creates ${pushD}, updates ${pushU}, deletes ${pushI}`,
			);
		}
	}

	if (next.length > 0) {
		console.info("");
		console.info("Next:");
		for (const line of next) console.info(`  ${line}`);
	}
});

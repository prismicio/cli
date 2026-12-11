import { PUBLISH_PENDING_PATH } from "../config";
import { readJsonFile, writeFileRecursive } from "./file";
import {
	getCoreDocument,
	getCoreDocumentData,
	saveDocumentDraft,
	setDocumentDraftStatus,
} from "./prismic/client";

// A marker change that `prismic check` made to a document and hasn't undone yet. It is saved
// before the change, and removed once the original is back. If the check is killed in between
// (a tool timeout, Ctrl-C), the next check on the repository puts the original back.

export type Pending = {
	repo: string;
	/** The document with the marker. */
	id: string;
	/** The document's published version before the change. */
	original: string;
	marker: string;
	date: string;
};

type RepositoryConfig = Parameters<typeof getCoreDocument>[1];

const readStore = () => readJsonFile<Pending[]>(PUBLISH_PENDING_PATH).catch(() => [] as Pending[]);

export async function savePending(pending: Pending): Promise<void> {
	const store = await readStore();
	await writeFileRecursive(PUBLISH_PENDING_PATH, JSON.stringify([...store, pending], null, 2));
}

export async function clearPending(marker: string): Promise<void> {
	const store = await readStore();
	const rest = store.filter((pending) => pending.marker !== marker);
	if (rest.length !== store.length)
		await writeFileRecursive(PUBLISH_PENDING_PATH, JSON.stringify(rest, null, 2));
}

export async function readPending(repo: string): Promise<Pending[]> {
	return (await readStore()).filter((pending) => pending.repo === repo);
}

/**
 * Puts a document back as it was before a marker change: publishes the original content when the
 * published version has the marker, or archives a draft with the marker. Returns what it did, or
 * `undefined` when the document has no marker (left as is, with any newer changes).
 */
export async function undoMarker(
	pending: Pending,
	api: RepositoryConfig,
): Promise<"republished" | "discarded" | undefined> {
	const core = await getCoreDocument(pending.id, api);
	const published = core.versions.find((version) => version.status === "published")?.version_id;
	const draft = core.versions.find((version) => version.status === "unclassified")?.version_id;
	const marked = async (version: string | undefined) =>
		!!version && JSON.stringify(await getCoreDocumentData(version, api)).includes(pending.marker);
	const publishedMarked = published !== pending.original && (await marked(published));
	if (publishedMarked) {
		const data = await getCoreDocumentData(pending.original, api);
		const base = draft ?? published!;
		await saveDocumentDraft(
			{ id: pending.id, baseVersionId: base, data, tags: core.tags ?? [] },
			api,
		);
		await setDocumentDraftStatus(pending.id, "published", api);
		return "republished";
	}
	if (await marked(draft)) {
		await setDocumentDraftStatus(pending.id, "archived", api);
		return "discarded";
	}
}

/** While a marker change is pending, a signal puts the original back before the process ends. */
export function undoOnSignal(pending: Pending, api: RepositoryConfig): () => void {
	const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
	const handler = (signal: NodeJS.Signals) => {
		void undoMarker(pending, api)
			.then(() => clearPending(pending.marker))
			.catch(() => undefined)
			.finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
	};
	for (const signal of signals) process.once(signal, handler);
	return () => {
		for (const signal of signals) process.off(signal, handler);
	};
}

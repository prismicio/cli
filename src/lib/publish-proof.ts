import { PUBLISH_TESTS_PATH } from "../config";
import { readJsonFile, writeFileRecursive } from "./file";

// A passed publish test, remembered per repository and site URL, so a later `prismic check`
// (after a new slice, say) doesn't ask for it again while the architecture evidence is unchanged.

/** How long a passed publish test counts, even with unchanged evidence. */
export const PROOF_MAX_AGE_DAYS = 30;

/** What the check saw about how the site serves pages. A change means the proof no longer holds. */
export type Evidence = {
	/** The routes in `prismic.config.json`. */
	routes: string;
	/** How the page looked served: from build output or a cache, rendered per request, or a dev server. */
	served: "stored" | "per-request" | "dev-server" | "unknown";
	/** The active publish webhooks' URLs. */
	webhooks: string[];
};

export type Proof = { date: string; how: string; path: string; evidence: Evidence };

type Store = Record<string, Proof>;

const key = (repo: string, site: string) => `${repo} ${new URL(site).origin}`;

export async function readProof(repo: string, site: string): Promise<Proof | undefined> {
	const store = await readJsonFile<Store>(PUBLISH_TESTS_PATH).catch(() => ({}) as Store);
	return store[key(repo, site)];
}

/** Saves a passed publish test, or forgets it with `undefined` (after a failed one). */
export async function saveProof(
	repo: string,
	site: string,
	proof: Proof | undefined,
): Promise<void> {
	const store = await readJsonFile<Store>(PUBLISH_TESTS_PATH).catch(() => ({}) as Store);
	if (proof) store[key(repo, site)] = proof;
	else if (key(repo, site) in store) delete store[key(repo, site)];
	else return;
	await writeFileRecursive(PUBLISH_TESTS_PATH, JSON.stringify(store, null, 2));
}

/** Why a remembered proof no longer counts, or `undefined` if it still does. */
export function staleReason(
	proof: Proof,
	evidence: Evidence,
	now = new Date(),
): string | undefined {
	const days = (now.getTime() - new Date(proof.date).getTime()) / 86_400_000;
	if (!(days <= PROOF_MAX_AGE_DAYS)) return `it is older than ${PROOF_MAX_AGE_DAYS} days`;
	const changed = [
		proof.evidence.routes !== evidence.routes && "the routes in `prismic.config.json`",
		proof.evidence.served !== evidence.served &&
			`how the page is served (then: ${proof.evidence.served}, now: ${evidence.served})`,
		proof.evidence.webhooks.join(" ") !== evidence.webhooks.join(" ") &&
			"the webhooks registered for publishes",
	].filter(Boolean);
	if (evidence.served === "dev-server" || evidence.served === "unknown")
		return "the check couldn't tell how the page is served";
	if (changed.length) return `${changed.join(", ")} changed since`;
}

/** The date of a proof, as `YYYY-MM-DD`. */
export const proofDate = (proof: Proof): string => proof.date.slice(0, 10);

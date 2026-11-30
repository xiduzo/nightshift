import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";

export function worktreeLocation(repoPath: string, shortId: string) {
	return {
		worktreePath: join(
			dirname(repoPath),
			`${basename(repoPath)}.nightshift`,
			shortId,
		),
		branch: `nightshift/${shortId}`,
	};
}

export function shortIdOfBranch(branch: string): string | null {
	return /^nightshift\/([0-9a-f]{8})$/.exec(branch)?.[1] ?? null;
}

export function isRunsBranch(shortId: string, branch: string): boolean {
	const own = worktreeLocation("", shortId).branch;
	return branch === own || branch.startsWith(`${own}-`);
}

export const KEPT_REFS = "refs/nightshift/kept/";

export function keptRefsOf(shortId: string) {
	const prefix = `${KEPT_REFS}${shortId}/`;
	return {
		prefix,
		copy: `${prefix}copy`,
		branch: (name: string) => `${prefix}heads/${name}`,
		handed: (name: string) =>
			`${prefix}handed/${createHash("sha256").update(name).digest("hex")}`,
	};
}

export type RestoredFrom = "branch" | "kept" | "origin" | "base";

export type Branches = {
	current: string | null;
	local: string[];
	remote: string[];
};

export const BASE_FETCH_TIMEOUT_MS = 30_000;

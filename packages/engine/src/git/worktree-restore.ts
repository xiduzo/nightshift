import { mkdir, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { Refusal } from "@nightshift/refusal";
import { type Git, gitOrThrow } from "./git";
import { addWorktree } from "./worktree-add";
import {
	BASE_FETCH_TIMEOUT_MS,
	keptRefsOf,
	type RestoredFrom,
	worktreeLocation,
} from "./worktree-places";

export type RestoreParts = {
	resolveCommit(repoPath: string, ref?: string): Promise<string>;
	refExists(cwd: string, ref: string): Promise<boolean>;
	isAncestor(cwd: string, ancestor: string, commit: string): Promise<boolean>;
	branchExists(cwd: string, name: string): Promise<boolean>;
	setWorktreeAuthor(
		repoPath: string,
		worktreePath: string,
		author: { name: string; email: string },
	): Promise<void>;
};

export function createWorktreeRestore(git: Git, parts: RestoreParts) {
	const {
		resolveCommit,
		refExists,
		isAncestor,
		branchExists,
		setWorktreeAuthor,
	} = parts;

	async function refsUnder(
		cwd: string,
		prefix: string,
	): Promise<Map<string, string>> {
		const out = await gitOrThrow(git, cwd, [
			"for-each-ref",
			"--format=%(objectname) %(refname)",
			prefix,
		]);
		const refs = new Map<string, string>();
		for (const line of out.split("\n").filter(Boolean)) {
			const [commit = "", ref = ""] = line.split(" ");
			refs.set(ref, commit);
		}
		return refs;
	}

	async function restoreStart(input: {
		repoPath: string;
		branch: string;
		keptCopy: string | null;
		baseRef: string;
		workGone: string | null;
	}): Promise<{ commit: string; from: RestoredFrom }> {
		const { repoPath, branch, keptCopy } = input;
		if (await branchExists(repoPath, branch)) {
			const tip = await resolveCommit(repoPath, `refs/heads/${branch}`);
			if (keptCopy && (await isAncestor(repoPath, tip, keptCopy))) {
				return { commit: keptCopy, from: "kept" };
			}
			return { commit: tip, from: "branch" };
		}
		if (keptCopy) return { commit: keptCopy, from: "kept" };
		const origin = `refs/remotes/origin/${branch}`;
		const fetched = await git
			.run(
				repoPath,
				[
					"fetch",
					"-q",
					"--no-tags",
					"origin",
					`+refs/heads/${branch}:${origin}`,
				],
				{
					timeoutMs: BASE_FETCH_TIMEOUT_MS,
					env: { GIT_TERMINAL_PROMPT: "0" },
				},
			)
			.catch(() => null);
		if (fetched?.exitCode !== 0) {
			console.warn(
				`[projects] fetching ${branch} from origin to make a run's copy again failed: ${fetched?.stderr ?? ""}`,
			);
		}
		if (await refExists(repoPath, `${origin}^{commit}`)) {
			return { commit: await resolveCommit(repoPath, origin), from: "origin" };
		}
		if (input.workGone !== null) throw new Refusal("conflict", input.workGone);
		return {
			commit: await resolveCommit(repoPath, input.baseRef),
			from: "base",
		};
	}

	async function restoreWorktree(input: {
		repoPath: string;
		shortId: string;
		was?: string;
		baseRef: string;
		author?: { name: string; email: string };
		workGone: string | null;
	}): Promise<{
		worktreePath: string;
		branch: string;
		baseRef: string;
		from: RestoredFrom;
	} | null> {
		const { repoPath, shortId } = input;
		const { worktreePath, branch } = worktreeLocation(repoPath, shortId);
		const was = input.was ?? worktreePath;
		if ((await stat(was).catch(() => null))?.isDirectory()) return null;
		await gitOrThrow(git, repoPath, ["worktree", "prune"]);
		const kept = keptRefsOf(shortId);
		const keptRefs = await refsUnder(repoPath, kept.prefix);
		const heads = `${kept.prefix}heads/`;
		let keptBranch = false;
		for (const [ref, commit] of keptRefs) {
			if (!ref.startsWith(heads)) continue;
			const name = ref.slice(heads.length);
			if (!(await branchExists(repoPath, name))) {
				await gitOrThrow(git, repoPath, ["branch", "--", name, commit]);
				if (name === branch) keptBranch = true;
			}
		}
		const start = await restoreStart({
			repoPath,
			branch,
			keptCopy: keptRefs.get(kept.copy) ?? null,
			baseRef: input.baseRef,
			workGone: input.workGone,
		});
		await mkdir(dirname(worktreePath), { recursive: true });
		await addWorktree(
			git,
			repoPath,
			start.from === "branch"
				? ["-q", worktreePath, branch]
				: ["-q", "-B", branch, worktreePath, start.commit],
		);
		if (input.author)
			await setWorktreeAuthor(repoPath, worktreePath, input.author);
		for (const [ref, commit] of keptRefs) {
			if (ref.startsWith(`${kept.prefix}handed/`)) continue;
			const own = ref.startsWith(heads) ? ref.slice(heads.length) : branch;
			if (await isAncestor(repoPath, commit, `refs/heads/${own}`)) {
				await gitOrThrow(git, repoPath, ["update-ref", "-d", ref]);
			}
		}
		const from = start.from === "branch" && keptBranch ? "kept" : start.from;
		return { worktreePath, branch, baseRef: input.baseRef, from };
	}

	return { restoreWorktree };
}

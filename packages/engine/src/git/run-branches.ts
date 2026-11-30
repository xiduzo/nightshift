import { realpath, rm, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import { type Git, GitError, gitOrThrow } from "./git";
import { KEPT_REFS, worktreeLocation } from "./worktree-places";

export type RunBranchState = {
	name: string;
	commit: string;
	unsaved: number;
};

export type RunCopyHead = {
	commit: string;
	branch: string | null;
	unsaved: number;
};

export type RunCopyState = {
	worktreePath: string;
	exists: boolean;
	registered: boolean;
	changes: number | null;
	head: RunCopyHead | null;
	branches: RunBranchState[];
};

export type RunRef = { shortId: string; baseRef: string };

export type RunBranches = ReturnType<typeof createRunBranches>;

const KEEPER = {
	GIT_AUTHOR_NAME: "Night Shift",
	GIT_AUTHOR_EMAIL: "nightshift@localhost",
	GIT_COMMITTER_NAME: "Night Shift",
	GIT_COMMITTER_EMAIL: "nightshift@localhost",
};

type DefaultBranch = { name: string; refs: string[] };

type KeptRef = { ref: string; commit: string };

export function createRunBranches(git: Git) {
	async function refExists(cwd: string, ref: string): Promise<boolean> {
		const result = await git.run(cwd, [
			"rev-parse",
			"--verify",
			"--quiet",
			ref,
		]);
		return result.exitCode === 0;
	}

	async function defaultBranch(
		repoPath: string,
	): Promise<DefaultBranch | null> {
		const head = await git.run(repoPath, [
			"symbolic-ref",
			"-q",
			"refs/remotes/origin/HEAD",
		]);
		const candidates =
			head.exitCode === 0 && head.stdout.startsWith("refs/remotes/origin/")
				? [head.stdout.slice("refs/remotes/origin/".length)]
				: ["main", "master"];
		for (const name of candidates) {
			const refs: string[] = [];
			for (const ref of [`refs/remotes/origin/${name}`, `refs/heads/${name}`]) {
				if (await refExists(repoPath, ref)) refs.push(ref);
			}
			if (refs.length > 0) return { name, refs };
		}
		return null;
	}

	async function listWorktrees(
		repoPath: string,
	): Promise<{ paths: Set<string>; checkedOut: Map<string, string> }> {
		const out = await gitOrThrow(git, repoPath, [
			"worktree",
			"list",
			"--porcelain",
		]);
		const paths = new Set<string>();
		const checkedOut = new Map<string, string>();
		let current: string | null = null;
		for (const line of out.split("\n")) {
			if (line.startsWith("worktree ")) {
				const path = line.slice("worktree ".length);
				current = await realpath(path).catch(() => null);
				paths.add(path);
				if (current) paths.add(current);
			} else if (line.startsWith("branch refs/heads/") && current) {
				checkedOut.set(line.slice("branch refs/heads/".length), current);
			}
		}
		return { paths, checkedOut };
	}

	async function nightshiftBranches(
		repoPath: string,
	): Promise<Map<string, string>> {
		const out = await gitOrThrow(git, repoPath, [
			"for-each-ref",
			"--format=%(objectname) %(refname)",
			"refs/heads/nightshift/",
		]);
		const local = new Map<string, string>();
		for (const line of out.split("\n").filter(Boolean)) {
			const [commit = "", ref = ""] = line.split(" ");
			local.set(ref.slice("refs/heads/".length), commit);
		}
		return local;
	}

	async function listKept(repoPath: string): Promise<Map<string, KeptRef[]>> {
		const out = await gitOrThrow(git, repoPath, [
			"for-each-ref",
			"--format=%(objectname) %(refname)",
			KEPT_REFS,
		]);
		const kept = new Map<string, KeptRef[]>();
		for (const line of out.split("\n").filter(Boolean)) {
			const [commit = "", ref = ""] = line.split(" ");
			const shortId = ref.slice(KEPT_REFS.length).split("/")[0] ?? "";
			if (shortId === "") continue;
			kept.set(shortId, [...(kept.get(shortId) ?? []), { ref, commit }]);
		}
		return kept;
	}

	async function revList(cwd: string, args: string[]): Promise<string[]> {
		const out = await gitOrThrow(git, cwd, ["rev-list", ...args]);
		return out.split("\n").filter(Boolean);
	}

	async function notCherryPicked(
		repoPath: string,
		upstream: string,
		ref: string,
	): Promise<Set<string>> {
		const out = await gitOrThrow(git, repoPath, ["cherry", upstream, ref]);
		const left = new Set<string>();
		for (const line of out.split("\n")) {
			if (line.startsWith("+ ")) left.add(line.slice(2));
		}
		return left;
	}

	async function squashMerged(
		repoPath: string,
		upstream: string,
		ref: string,
	): Promise<boolean> {
		const base = await git.run(repoPath, ["merge-base", upstream, ref]);
		if (base.exitCode !== 0 || !base.stdout) return false;
		const [tree, baseTree] = await Promise.all([
			git.run(repoPath, ["rev-parse", `${ref}^{tree}`]),
			git.run(repoPath, ["rev-parse", `${base.stdout}^{tree}`]),
		]);
		if (tree.exitCode !== 0 || tree.stdout === baseTree.stdout) return false;
		const squashed = await git.run(
			repoPath,
			[
				"commit-tree",
				"--no-gpg-sign",
				"-p",
				base.stdout,
				"-m",
				"squash",
				tree.stdout,
			],
			{ env: KEEPER },
		);
		if (squashed.exitCode !== 0 || !squashed.stdout) return false;
		const cherry = await git.run(repoPath, [
			"cherry",
			upstream,
			squashed.stdout,
		]);
		return cherry.exitCode === 0 && cherry.stdout.startsWith("- ");
	}

	async function unsavedCommits(
		repoPath: string,
		ref: string,
		main: DefaultBranch | null,
		base: readonly string[],
	): Promise<number> {
		const localDefault = main?.refs.find((r) => r.startsWith("refs/heads/"));
		let only = new Set(
			await revList(repoPath, [
				ref,
				"--not",
				"--remotes=origin",
				...(localDefault ? [localDefault] : []),
				...base,
			]),
		);
		if (only.size === 0 || !main) return only.size;
		for (const upstream of main.refs) {
			const left = await notCherryPicked(repoPath, upstream, ref);
			only = new Set([...only].filter((commit) => left.has(commit)));
			if (only.size === 0) return 0;
		}
		for (const upstream of main.refs) {
			if (await squashMerged(repoPath, upstream, ref)) return 0;
		}
		return only.size;
	}

	async function isFolder(path: string): Promise<boolean> {
		return (await stat(path).catch(() => null))?.isDirectory() ?? false;
	}

	async function headOf(
		cwd: string,
	): Promise<{ commit: string; branch: string | null } | null> {
		const commit = await git.run(cwd, ["rev-parse", "--verify", "HEAD"]);
		if (commit.exitCode !== 0 || !commit.stdout) return null;
		const branch = await git.run(cwd, [
			"symbolic-ref",
			"--short",
			"-q",
			"HEAD",
		]);
		return {
			commit: commit.stdout,
			branch: branch.exitCode === 0 && branch.stdout ? branch.stdout : null,
		};
	}

	async function inspect(
		repoPath: string,
		runs: readonly RunRef[],
	): Promise<Map<string, RunCopyState>> {
		const [main, worktrees, local] = await Promise.all([
			defaultBranch(repoPath),
			listWorktrees(repoPath),
			nightshiftBranches(repoPath),
		]);
		const states = new Map<string, RunCopyState>();
		for (const run of runs) {
			const { worktreePath, branch } = worktreeLocation(repoPath, run.shortId);
			const exists = await isFolder(worktreePath);
			const real = exists
				? await realpath(worktreePath).catch(() => worktreePath)
				: worktreePath;
			const registered =
				worktrees.paths.has(worktreePath) || worktrees.paths.has(real);
			let changes: number | null = 0;
			let checkedOut: Awaited<ReturnType<typeof headOf>> = null;
			if (exists) {
				const status = registered
					? await git.run(worktreePath, ["status", "--porcelain"])
					: null;
				changes =
					status?.exitCode === 0
						? status.stdout.split("\n").filter(Boolean).length
						: null;
				if (registered) checkedOut = await headOf(worktreePath);
			}
			const names = [...local.keys()].filter(
				(name) =>
					(name === branch || name.startsWith(`${branch}-`)) &&
					(worktrees.checkedOut.get(name) ?? real) === real,
			);
			const base =
				(names.length > 0 || checkedOut) &&
				(await refExists(repoPath, `${run.baseRef}^{commit}`))
					? [run.baseRef]
					: [];
			const branches: RunBranchState[] = [];
			for (const name of names) {
				branches.push({
					name,
					commit: local.get(name) ?? "",
					unsaved: await unsavedCommits(
						repoPath,
						`refs/heads/${name}`,
						main,
						base,
					),
				});
			}
			const head: RunCopyHead | null = checkedOut && {
				...checkedOut,
				unsaved:
					branches.find((b) => b.commit === checkedOut.commit)?.unsaved ??
					(await unsavedCommits(repoPath, checkedOut.commit, main, base)),
			};
			states.set(run.shortId, {
				worktreePath,
				exists,
				registered,
				changes,
				head,
				branches,
			});
		}
		return states;
	}

	async function commitChanges(cwd: string, message: string): Promise<string> {
		const indexPath = await gitOrThrow(git, cwd, [
			"rev-parse",
			"--git-path",
			"nightshift-kept-index",
		]);
		const index = isAbsolute(indexPath) ? indexPath : join(cwd, indexPath);
		const env = { GIT_INDEX_FILE: index };
		const must = async (args: string[], extra = {}): Promise<string> => {
			const result = await git.run(cwd, args, { env: { ...env, ...extra } });
			if (result.exitCode !== 0) {
				throw new GitError(args, result.exitCode, result.stderr);
			}
			return result.stdout;
		};
		try {
			await must(["read-tree", "HEAD"]);
			await must(["add", "--all"]);
			const tree = await must(["write-tree"]);
			const args = [
				"commit-tree",
				"--no-gpg-sign",
				"-p",
				"HEAD",
				"-m",
				message,
				tree,
			];
			const commit = await git.run(cwd, args, { env });
			if (commit.exitCode === 0 && commit.stdout) return commit.stdout;
			return await must(args, KEEPER);
		} finally {
			await rm(index, { force: true });
		}
	}

	async function keep(
		repoPath: string,
		ref: string,
		commit: string,
	): Promise<void> {
		await gitOrThrow(git, repoPath, ["update-ref", ref, commit]);
	}

	async function deleteRef(repoPath: string, ref: string): Promise<void> {
		await gitOrThrow(git, repoPath, ["update-ref", "-d", ref]);
	}

	async function removeWorktree(
		repoPath: string,
		worktreePath: string,
		options: { force?: boolean } = {},
	): Promise<void> {
		await gitOrThrow(git, repoPath, [
			"worktree",
			"remove",
			...(options.force ? ["--force"] : []),
			worktreePath,
		]);
		await prune(repoPath);
	}

	async function deleteBranch(repoPath: string, name: string): Promise<void> {
		await gitOrThrow(git, repoPath, ["branch", "-D", "--", name]);
	}

	async function prune(repoPath: string): Promise<void> {
		await gitOrThrow(git, repoPath, ["worktree", "prune"]);
	}

	return {
		defaultBranch,
		inspect,
		listKept,
		commitChanges,
		keep,
		deleteRef,
		removeWorktree,
		deleteBranch,
		prune,
	};
}

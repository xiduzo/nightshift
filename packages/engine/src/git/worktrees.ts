import { mkdir, realpath } from "node:fs/promises";
import { dirname } from "node:path";
import { Refusal } from "@nightshift/refusal";

import { DirtyWorktreeError } from "./dirty-worktree";
import { type Git, gitOrThrow, systemGit } from "./git";
import { branchName, revision } from "./git-names";
import { createHandOff } from "./hand-off";
import { hideSessionFiles, removeStaleSessionFiles } from "./session-files";
import { addWorktree } from "./worktree-add";
import {
	BASE_FETCH_TIMEOUT_MS,
	type Branches,
	worktreeLocation,
} from "./worktree-places";
import { createWorktreeRestore } from "./worktree-restore";

export function baseNotFetched(branch: string): string {
	return `Night Shift could not get the newest ${branch}. This run starts from the ${branch} on the run's computer.`;
}

export function baseDiverged(branch: string): string {
	return `The newest ${branch} and the ${branch} on the run's computer have different commits. This run starts from the one on the run's computer.`;
}

type CopySessions = {
	sessionIn(cwd: string): Promise<boolean>;
};

const NO_SESSIONS: CopySessions = { sessionIn: async () => false };

const turningOn = new Map<string, Promise<void>>();
export function createWorktrees(
	git: Git,
	{ sessionIn }: CopySessions = NO_SESSIONS,
) {
	async function resolveRepoTopLevel(path: string): Promise<string> {
		let real: string;
		try {
			real = await realpath(path);
		} catch {
			throw new Refusal("invalid", `The folder ${path} does not exist.`);
		}
		const result = await git.run(real, ["rev-parse", "--show-toplevel"]);
		if (result.exitCode !== 0 || !result.stdout) {
			throw new Refusal(
				"invalid",
				`${path} is not a git repository. Pick the folder of a git clone.`,
			);
		}
		const topLevel = await realpath(result.stdout);
		if (topLevel !== real) {
			throw new Refusal(
				"invalid",
				`${path} is inside a git repository, but it is not the top folder. Use ${topLevel}.`,
			);
		}
		return topLevel;
	}

	async function originUrl(repoPath: string): Promise<string | null> {
		const result = await git.run(repoPath, ["remote", "get-url", "origin"]);
		return result.exitCode === 0 && result.stdout ? result.stdout : null;
	}

	async function resolveCommit(
		repoPath: string,
		ref = "HEAD",
	): Promise<string> {
		const result = await git.run(repoPath, [
			"rev-parse",
			"--verify",
			"--quiet",
			`${ref}^{commit}`,
		]);
		if (result.exitCode !== 0 || !result.stdout) {
			throw new Refusal(
				"invalid",
				`The branch or commit "${ref}" does not exist in this project.`,
			);
		}
		return result.stdout;
	}

	async function refExists(cwd: string, ref: string): Promise<boolean> {
		const result = await git.run(cwd, [
			"rev-parse",
			"--verify",
			"--quiet",
			ref,
		]);
		return result.exitCode === 0;
	}

	async function configValue(cwd: string, key: string): Promise<string | null> {
		const result = await git.run(cwd, ["config", "--get", key]);
		return result.exitCode === 0 && result.stdout ? result.stdout : null;
	}

	async function remoteOfBase(
		repoPath: string,
		ref: string,
	): Promise<{ remote: string; branch: string; label: string } | null> {
		const name = ref.replace(/^refs\/heads\//, "");
		if (await refExists(repoPath, `refs/heads/${name}`)) {
			const remote = await configValue(repoPath, `branch.${name}.remote`);
			const merge = await configValue(repoPath, `branch.${name}.merge`);
			if (remote && remote !== "." && merge?.startsWith("refs/heads/")) {
				return { remote, branch: merge.slice(11), label: name };
			}
			if (await refExists(repoPath, `refs/remotes/origin/${name}`)) {
				return { remote: "origin", branch: name, label: name };
			}
			return null;
		}
		const tracking = ref.replace(/^refs\/remotes\//, "");
		if (!(await refExists(repoPath, `refs/remotes/${tracking}`))) return null;
		const remotes = await git.run(repoPath, ["remote"]);
		if (remotes.exitCode !== 0) return null;
		for (const remote of remotes.stdout.split("\n").filter(Boolean)) {
			if (tracking.startsWith(`${remote}/`)) {
				const branch = tracking.slice(remote.length + 1);
				return { remote, branch, label: tracking };
			}
		}
		return null;
	}

	async function isAncestor(
		cwd: string,
		ancestor: string,
		commit: string,
	): Promise<boolean> {
		const result = await git.run(cwd, [
			"merge-base",
			"--is-ancestor",
			ancestor,
			commit,
		]);
		return result.exitCode === 0;
	}

	async function startCommit(
		repoPath: string,
		ref: string,
		shortId: string,
	): Promise<{ commit: string; warning: string | null }> {
		const local = await resolveCommit(repoPath, ref);
		const source = await remoteOfBase(repoPath, ref);
		if (!source) return { commit: local, warning: null };
		const fetched = `refs/nightshift/base/${shortId}`;
		try {
			const result = await git.run(
				repoPath,
				[
					"fetch",
					"--quiet",
					"--no-tags",
					"--no-write-fetch-head",
					"--refmap=",
					source.remote,
					`+refs/heads/${source.branch}:${fetched}`,
				],
				{
					timeoutMs: BASE_FETCH_TIMEOUT_MS,
					env: { GIT_TERMINAL_PROMPT: "0" },
				},
			);
			const newest =
				result.exitCode === 0 && !result.timedOut
					? await git.run(repoPath, [
							"rev-parse",
							"--verify",
							"--quiet",
							`${fetched}^{commit}`,
						])
					: null;
			const remote = newest?.exitCode === 0 ? newest.stdout : "";
			if (!remote) {
				console.warn(
					`[projects] fetching ${source.branch} from ${source.remote} for a run failed${result.timedOut ? " (timed out)" : ""}: ${result.stderr}`,
				);
				return { commit: local, warning: baseNotFetched(source.label) };
			}
			if (remote === local || (await isAncestor(repoPath, local, remote))) {
				return { commit: remote, warning: null };
			}
			if (await isAncestor(repoPath, remote, local)) {
				return { commit: local, warning: null };
			}
			return { commit: local, warning: baseDiverged(source.label) };
		} catch (error) {
			console.warn(`[projects] fetching a run's base failed: ${error}`);
			return { commit: local, warning: baseNotFetched(source.label) };
		} finally {
			await git.run(repoPath, ["update-ref", "-d", fetched]).catch(() => {});
		}
	}

	async function createWorktree(input: {
		repoPath: string;
		shortId: string;
		baseRef?: string;
		author?: { name: string; email: string };
	}): Promise<{
		worktreePath: string;
		branch: string;
		baseRef: string;
		warning?: string;
	}> {
		const start =
			input.baseRef === undefined
				? {
						commit: await resolveCommit(input.repoPath, "HEAD"),
						warning: null,
					}
				: await startCommit(input.repoPath, input.baseRef, input.shortId);
		const baseRef = start.commit;
		const { worktreePath, branch } = worktreeLocation(
			input.repoPath,
			input.shortId,
		);
		await mkdir(dirname(worktreePath), { recursive: true });
		await addWorktree(git, input.repoPath, [
			"-b",
			branch,
			worktreePath,
			baseRef,
		]);
		if (input.author)
			await setWorktreeAuthor(input.repoPath, worktreePath, input.author);
		return {
			worktreePath,
			branch,
			baseRef,
			...(start.warning ? { warning: start.warning } : {}),
		};
	}

	async function setWorktreeAuthor(
		repoPath: string,
		worktreePath: string,
		author: { name: string; email: string },
	): Promise<void> {
		let pending = turningOn.get(repoPath);
		if (!pending) {
			pending = turnOnWorktreeConfig(repoPath).finally(() =>
				turningOn.delete(repoPath),
			);
			turningOn.set(repoPath, pending);
		}
		await pending;
		await gitOrThrow(git, worktreePath, [
			"config",
			"--worktree",
			"user.name",
			author.name,
		]);
		await gitOrThrow(git, worktreePath, [
			"config",
			"--worktree",
			"user.email",
			author.email,
		]);
	}

	async function turnOnWorktreeConfig(repoPath: string): Promise<void> {
		const key = "extensions.worktreeConfig";
		const current = await git.run(repoPath, [
			"config",
			"--local",
			"--bool",
			"--get",
			key,
		]);
		if (current.exitCode === 0 && current.stdout === "true") return;
		await gitOrThrow(git, repoPath, ["config", key, "true"]);
	}

	async function currentBranch(cwd: string): Promise<string | null> {
		const result = await git.run(cwd, [
			"symbolic-ref",
			"--short",
			"-q",
			"HEAD",
		]);
		return result.exitCode === 0 && result.stdout ? result.stdout : null;
	}

	async function listBranches(cwd: string): Promise<Branches> {
		const refs = await gitOrThrow(git, cwd, [
			"for-each-ref",
			"--sort=-committerdate",
			"--format=%(refname)",
			"refs/heads",
			"refs/remotes",
		]);
		const local: string[] = [];
		const remote: string[] = [];
		for (const ref of refs.split("\n")) {
			if (ref.startsWith("refs/heads/")) local.push(ref.slice(11));
			else if (ref.startsWith("refs/remotes/") && !ref.endsWith("/HEAD"))
				remote.push(ref.slice(13));
		}
		return { current: await currentBranch(cwd), local, remote };
	}

	async function branchExists(cwd: string, name: string): Promise<boolean> {
		const result = await git.run(cwd, [
			"rev-parse",
			"--verify",
			"--quiet",
			`refs/heads/${name}`,
		]);
		return result.exitCode === 0;
	}

	async function removeStale(cwd: string): Promise<void> {
		if (!(await sessionIn(cwd))) await removeStaleSessionFiles(git, cwd);
	}

	async function settleSessionFiles(cwd: string): Promise<void> {
		await hideSessionFiles(git, cwd);
		await removeStale(cwd);
	}

	async function uncommittedChanges(cwd: string): Promise<string[]> {
		await hideSessionFiles(git, cwd);
		const out = await gitOrThrow(git, cwd, ["status", "--porcelain"]);
		return out ? out.split("\n").filter(Boolean) : [];
	}

	async function freeBranchName(cwd: string, name: string): Promise<string> {
		branchName(name);
		if (!(await branchExists(cwd, name))) return name;
		for (let n = 2; ; n++) {
			const candidate = `${name}-${n}`;
			if (!(await branchExists(cwd, candidate))) return candidate;
		}
	}

	async function createAndCheckoutBranch(
		cwd: string,
		branch: string,
		base: string,
	): Promise<void> {
		await refuseDirty(cwd);
		await gitOrThrow(git, cwd, [
			"checkout",
			"-q",
			"-b",
			branchName(branch),
			revision(base),
		]);
	}

	async function checkoutBranch(cwd: string, branch: string): Promise<void> {
		if ((await currentBranch(cwd)) === branch) return;
		await refuseDirty(cwd);
		await gitOrThrow(git, cwd, ["checkout", "-q", branchName(branch)]);
	}

	async function refuseDirty(cwd: string): Promise<void> {
		const changes = await uncommittedChanges(cwd);
		if (changes.length === 0) return;
		const shown = changes
			.slice(0, 5)
			.map((line) => line.slice(3))
			.join(", ");
		const more = changes.length > 5 ? ` and ${changes.length - 5} more` : "";
		throw new DirtyWorktreeError(
			`The run's copy of the project has changes that are not committed (${shown}${more}). Night Shift does not commit for you. Make the body flow commit its work.`,
		);
	}

	const { pushRunBranch, pullRunBranch } = createHandOff(git, {
		resolveCommit,
		isAncestor,
		branchExists,
		currentBranch,
		uncommittedChanges,
		removeStaleSessionFiles: removeStale,
		setWorktreeAuthor,
	});

	const { restoreWorktree } = createWorktreeRestore(git, {
		resolveCommit,
		refExists,
		isAncestor,
		branchExists,
		setWorktreeAuthor,
	});

	return {
		resolveRepoTopLevel,
		originUrl,
		resolveCommit,
		createWorktree,
		setWorktreeAuthor,
		currentBranch,
		listBranches,
		branchExists,
		uncommittedChanges,
		freeBranchName,
		createAndCheckoutBranch,
		checkoutBranch,
		pushRunBranch,
		pullRunBranch,
		restoreWorktree,
		settleSessionFiles,
	};
}

export const {
	resolveRepoTopLevel,
	originUrl,
	resolveCommit,
	createWorktree,
	setWorktreeAuthor,
	currentBranch,
	listBranches,
	branchExists,
	uncommittedChanges,
	freeBranchName,
	createAndCheckoutBranch,
	checkoutBranch,
	pushRunBranch,
	pullRunBranch,
	restoreWorktree,
} = createWorktrees(systemGit());

export const git = systemGit().run;

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { commitFile, createSandbox, mustGit } from "../testing/test-support";
import { systemGit } from "./git";
import { worktreeLocation } from "./worktree-places";
import {
	createWorktree,
	createWorktrees,
	pullRunBranch,
	pushRunBranch,
} from "./worktrees";

export const HAND_OFF_TIMEOUT_MS = 30_000;
export const shortId = "abcdef12";
export const own = `nightshift/${shortId}`;

export const commit = (cwd: string, ...extra: string[]) =>
	mustGit(cwd, [
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@nightshift.invalid",
		"-c",
		"commit.gpgsign=false",
		"commit",
		"-q",
		"--allow-empty",
		"-m",
		`work ${Math.random()}`,
		...extra,
	]);

export const tip = (cwd: string, branch: string) =>
	mustGit(cwd, ["rev-parse", `refs/heads/${branch}`]);
export const refs = (cwd: string) =>
	mustGit(cwd, [
		"for-each-ref",
		"--format=%(objectname) %(refname)",
		"refs/heads",
		"refs/nightshift",
	]);
export const copies = (cwd: string) => mustGit(cwd, ["worktree", "list"]);
export const take = (
	repoPath: string,
	sent: { branch: string; commit: string },
	run = shortId,
) => pullRunBranch({ repoPath, shortId: run, ...sent });

export const git = (cwd: string, ...args: string[]) =>
	mustGit(cwd, [
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@nightshift.invalid",
		"-c",
		"commit.gpgsign=false",
		...args,
	]);
export const file = async (cwd: string, name: string) => {
	await commitFile(cwd, name);
};

export function gitWith(
	before: (args: string[], input: string) => Promise<void> | undefined,
) {
	const system = systemGit();
	return createWorktrees({
		...system,
		run: async (cwd, args, options) => {
			await before(args, options?.input ?? "");
			return system.run(cwd, args, options);
		},
	});
}

export async function handOffGround() {
	const sandbox = await createSandbox();
	const origin = join(sandbox.root, "origin.git");
	await mustGit(sandbox.root, ["init", "-q", "--bare", "-b", "main", origin]);
	const a = sandbox.repoPath;
	await mustGit(a, ["remote", "add", "origin", origin]);
	await mustGit(a, ["push", "-q", "origin", "HEAD"]);
	const b = join(sandbox.root, "there", "clone");
	await mkdir(join(sandbox.root, "there"));
	await mustGit(sandbox.root, ["clone", "-q", origin, b]);
	const copyA = (await createWorktree({ repoPath: a, shortId })).worktreePath;
	const copyB = worktreeLocation(b, shortId).worktreePath;
	async function handFeat() {
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		await take(b, sent);
		return sent;
	}
	async function handFeatOnLater(later: string) {
		const copyLater = (await createWorktree({ repoPath: a, shortId: later }))
			.worktreePath;
		await mustGit(copyA, ["checkout", "-q", "--detach"]);
		await mustGit(copyLater, ["checkout", "-q", "feat"]);
		await commit(copyLater);
		return pushRunBranch(copyLater, `nightshift/${later}`);
	}
	async function someone(branch: string) {
		const there = join(sandbox.root, "someone");
		const origin = join(sandbox.root, "origin.git");
		await mustGit(sandbox.root, ["clone", "-q", origin, there]);
		await mustGit(there, ["checkout", "-q", branch]);
		await file(there, "theirs.txt");
		return there;
	}
	async function mainMoves() {
		const other = join(sandbox.root, "other");
		await mustGit(sandbox.root, [
			"clone",
			"-q",
			join(sandbox.root, "origin.git"),
			other,
		]);
		await file(other, "elsewhere.txt");
		await git(other, "push", "-q", "origin", "main");
	}
	return {
		sandbox,
		a,
		b,
		copyA,
		copyB,
		handFeat,
		handFeatOnLater,
		someone,
		mainMoves,
	};
}

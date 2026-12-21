import {
	lstat,
	mkdir,
	readdir,
	readFile,
	realpath,
	stat,
} from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { Refusal } from "@nightshift/refusal";
import { DirtyWorktreeError } from "./dirty-worktree";
import { type Git, GitError, gitOrThrow } from "./git";
import { branchName, objectId } from "./git-names";
import { firstCommit, movesOf, runMade } from "./run-made";
import { addWorktree } from "./worktree-add";
import {
	isRunsBranch,
	KEPT_REFS,
	keptRefsOf,
	shortIdOfBranch,
	worktreeLocation,
} from "./worktree-places";

export type HandOffParts = {
	resolveCommit(repoPath: string, ref?: string): Promise<string>;
	isAncestor(cwd: string, ancestor: string, commit: string): Promise<boolean>;
	branchExists(cwd: string, name: string): Promise<boolean>;
	currentBranch(cwd: string): Promise<string | null>;
	uncommittedChanges(cwd: string): Promise<string[]>;
	removeStaleSessionFiles(cwd: string): Promise<void>;
	setWorktreeAuthor(
		repoPath: string,
		worktreePath: string,
		author: { name: string; email: string },
	): Promise<void>;
};

function changesShown(changes: readonly string[]): string {
	const shown = changes
		.slice(0, 5)
		.map((line) => line.slice(3))
		.join(", ");
	return changes.length > 5 ? `${shown} and ${changes.length - 5} more` : shown;
}

const isShortId = (text: string) => /^[0-9a-f]{8}$/.test(text);

function runCopyId(repoPath: string, path: string): string | null {
	const id = basename(path);
	return basename(dirname(path)) === `${basename(repoPath)}.nightshift` &&
		isShortId(id)
		? id
		: null;
}

type BranchMove = {
	branch: string;
	commit: string;
	from: string | null;
	note: { ref: string; from: string | null } | null;
};

const OTHER_WORK =
	/^The branch "(.+)" on this device has commits that the run does not have\.(?: The run ([0-9a-f]{8}) has them\.)?$/;

export function branchHasOtherWork(
	branch: string,
	holder: string | null = null,
): string {
	const has = `The branch "${branch}" on this device has commits that the run does not have.`;
	return holder === null ? has : `${has} The run ${holder} has them.`;
}

export function otherWork(
	message: string,
): { branch: string; shortId: string | null } | null {
	const found = OTHER_WORK.exec(message);
	return found?.[1] ? { branch: found[1], shortId: found[2] ?? null } : null;
}

export function notOnRemote(branch: string): string {
	return `The branch "${branch}" of the project's remote does not have the run's work now. Someone else may have changed it. Run the step again to hand the work on again.`;
}

export function branchInUse(branch: string): string {
	return `The branch "${branch}" is open in another folder on this device. Switch that folder to another branch, then try again.`;
}

export function createHandOff(git: Git, parts: HandOffParts) {
	const {
		resolveCommit,
		isAncestor,
		branchExists,
		currentBranch,
		uncommittedChanges,
		removeStaleSessionFiles,
		setWorktreeAuthor,
	} = parts;

	async function pushRunBranch(
		cwd: string,
		runBranch: string,
	): Promise<{ commit: string; branch: string }> {
		branchName(runBranch);
		await removeStaleSessionFiles(cwd);
		const changes = await uncommittedChanges(cwd);
		if (changes.length > 0) {
			throw new DirtyWorktreeError(
				`The run's copy of the project has changes that are not committed (${changesShown(changes)}). Night Shift does not commit for you, so the work cannot move to the next device. Make the step before commit its work.`,
			);
		}
		const branch = (await currentBranch(cwd)) ?? runBranch;
		const commit = await gitOrThrow(git, cwd, ["rev-parse", "HEAD"]);
		const shortId = shortIdOfBranch(runBranch);
		const madeHere =
			shortId !== null &&
			!isRunsBranch(shortId, branch) &&
			(await madeInCopy(cwd, { shortId, branch, tip: commit }));
		const refspecs = [`+${commit}:refs/heads/${branch}`];
		if (branch !== runBranch && (await branchExists(cwd, runBranch))) {
			refspecs.push(`+refs/heads/${runBranch}:refs/heads/${runBranch}`);
		}
		await gitOrThrow(git, cwd, ["push", "-q", "origin", ...refspecs]);
		if (madeHere) {
			const ref = keptRefsOf(shortId).handed(branch);
			await git.run(cwd, ["update-ref", ref, commit]);
		}
		return { commit, branch };
	}

	async function branchTip(
		cwd: string,
		branch: string,
	): Promise<string | null> {
		const result = await git.run(cwd, [
			"rev-parse",
			"--verify",
			"--quiet",
			`refs/heads/${branch}`,
		]);
		return result.exitCode === 0 ? result.stdout : null;
	}

	async function handedTip(
		cwd: string,
		shortId: string,
		branch: string,
	): Promise<string | null> {
		const ref = keptRefsOf(shortId).handed(branch);
		const result = await git.run(cwd, [
			"rev-parse",
			"--verify",
			"--quiet",
			ref,
		]);
		return result.exitCode === 0 ? result.stdout : null;
	}

	async function gitFile(cwd: string, path: string): Promise<string> {
		const found = await git.run(cwd, ["rev-parse", "--git-path", path]);
		if (found.exitCode !== 0) return "";
		return readFile(resolve(cwd, found.stdout), "utf8").catch(() => "");
	}

	async function madeInCopy(
		cwd: string,
		run: { shortId: string; branch: string; tip: string },
	): Promise<boolean> {
		const handed = await handedTip(cwd, run.shortId, run.branch);
		const [branch, head] = await Promise.all([
			gitFile(cwd, `logs/refs/heads/${run.branch}`),
			gitFile(cwd, "logs/HEAD"),
		]);
		const first = firstCommit(branch);
		const bornOn =
			first !== null &&
			((await isAncestor(cwd, first, `refs/remotes/origin/${run.branch}`)) ||
				(await onlyOn(cwd, { ...run, tip: first }, [])).length === 0)
				? first
				: null;
		const forward = new Map<string, string[]>();
		for (const move of new Set(movesOf(branch))) {
			const [old = "", now = ""] = move.split(">");
			if (await isAncestor(cwd, old, now)) {
				const brought = { ...run, tip: now };
				forward.set(move, await onlyOn(cwd, brought, [old], false));
			}
		}
		const known = [handed, bornOn].filter((id) => id !== null);
		const only = await onlyOn(cwd, run, known);
		return runMade({ branch, head }, { ...run, handed, forward, bornOn, only });
	}

	async function onlyOn(
		cwd: string,
		{ shortId, branch, tip }: { shortId: string; branch: string; tip: string },
		known: readonly string[],
		ownKeeps = true,
	): Promise<string[]> {
		const list = async (...args: string[]) =>
			(await gitOrThrow(git, cwd, args)).split("\n").filter(Boolean);
		const noted = new Set(
			(await list("for-each-ref", "--format=%(refname)", KEPT_REFS)).map(
				(ref) => ref.slice(ref.lastIndexOf("/") + 1),
			),
		);
		const names = await list(
			"for-each-ref",
			"--format=%(refname:lstrip=2)",
			"refs/heads",
		);
		const own = worktreeLocation("", shortId).branch;
		const handedRef = keptRefsOf("").handed;
		const moved = [
			branch,
			`${worktreeLocation("", "").branch}*`,
			...names.filter((name) =>
				noted.has(handedRef(name).slice(handedRef(name).lastIndexOf("/") + 1)),
			),
		];
		return list(
			"rev-list",
			"--ignore-missing",
			tip,
			"--not",
			...moved.map((name) => `--exclude=${name}`),
			"--branches",
			...moved.map((name) => `--exclude=origin/${name}`),
			"--remotes",
			"--tags",
			...(ownKeeps ? [`refs/heads/${own}`, `refs/remotes/origin/${own}`] : []),
			...known,
		);
	}

	async function moveOf(
		repoPath: string,
		shortId: string,
		branch: string,
		commit: string,
	): Promise<BranchMove> {
		const from = await branchTip(repoPath, branch);
		const move = { branch, commit, from, note: null };
		if (isRunsBranch(shortId, branch)) return move;
		const handed = await handedTip(repoPath, shortId, branch);
		if (from === null || from === handed) {
			const ref = keptRefsOf(shortId).handed(branch);
			return { ...move, note: { ref, from: handed } };
		}
		if (await isAncestor(repoPath, from, commit)) return move;
		const holder = await runThatHas(repoPath, shortId, branch, from);
		throw new Refusal("conflict", branchHasOtherWork(branch, holder));
	}

	async function runThatHas(
		repoPath: string,
		shortId: string,
		branch: string,
		tip: string,
	): Promise<string | null> {
		let path = "";
		for (const line of (
			await gitOrThrow(git, repoPath, ["worktree", "list", "--porcelain"])
		).split("\n")) {
			if (line.startsWith("worktree ")) path = line.slice("worktree ".length);
			else if (line === `branch refs/heads/${branch}`) {
				const id = runCopyId(repoPath, path);
				if (id !== null && id !== shortId) return id;
			}
		}
		const note = keptRefsOf("").handed(branch).slice(KEPT_REFS.length);
		for (const line of (
			await gitOrThrow(git, repoPath, [
				"for-each-ref",
				"--format=%(objectname) %(refname)",
				KEPT_REFS,
			])
		).split("\n")) {
			const [commit = "", ref = ""] = line.split(" ");
			const [id = "", ...rest] = ref.slice(KEPT_REFS.length).split("/");
			if (
				commit === tip &&
				`/${rest.join("/")}` === note &&
				isShortId(id) &&
				id !== shortId
			) {
				return id;
			}
		}
		return null;
	}

	async function adminOf(
		repoPath: string,
		copy: string,
		branch: string,
	): Promise<string> {
		const common = resolve(
			repoPath,
			await gitOrThrow(git, repoPath, ["rev-parse", "--git-common-dir"]),
		);
		const admins = join(common, "worktrees");
		for (const name of await readdir(admins).catch(() => [])) {
			const gitdir = await readFile(join(admins, name, "gitdir"), "utf8")
				.then((text) => dirname(text.trim()))
				.catch(() => "");
			if (gitdir === copy) return join(admins, name);
		}
		throw new Refusal("conflict", branchInUse(branch));
	}

	async function earlierCopiesOn(
		repoPath: string,
		worktreePath: string,
		branch: string,
	): Promise<string[]> {
		const own = await realpath(worktreePath).catch(() => worktreePath);
		const copies: string[] = [];
		let path = "";
		for (const line of (
			await gitOrThrow(git, repoPath, ["worktree", "list", "--porcelain"])
		).split("\n")) {
			if (line.startsWith("worktree ")) path = line.slice("worktree ".length);
			else if (
				line === `branch refs/heads/${branch}` &&
				path !== own &&
				path !== worktreePath
			) {
				if (runCopyId(repoPath, path) === null) {
					throw new Refusal("conflict", branchInUse(branch));
				}
				copies.push(await adminOf(repoPath, path, branch));
			}
		}
		return copies;
	}

	async function freedFrom(
		repoPath: string,
		admins: readonly string[],
		branch: string,
		take: () => Promise<void>,
	): Promise<void> {
		const head = (admin: string, ...args: string[]) =>
			gitOrThrow(git, repoPath, [`--git-dir=${admin}`, ...args]);
		const freed: string[] = [];
		if (admins.length === 0) return take();
		try {
			const tip = await gitOrThrow(git, repoPath, [
				"rev-parse",
				`refs/heads/${branch}`,
			]);
			for (const admin of admins) {
				await head(admin, "update-ref", "--no-deref", "HEAD", tip);
				freed.push(admin);
			}
			await take();
		} catch (error) {
			for (const admin of freed) {
				await head(admin, "symbolic-ref", "HEAD", `refs/heads/${branch}`).catch(
					() => undefined,
				);
			}
			throw error;
		}
	}

	async function changeRefs(
		cwd: string,
		changes: readonly {
			ref: string;
			from: string | null;
			to: string | null;
		}[],
	): Promise<void> {
		const args = ["update-ref", "--stdin"];
		const none = (id: string) => "0".repeat(id.length);
		const input = changes
			.map(({ ref, from, to }) => {
				const any = to ?? from ?? "";
				return `update ${ref} ${to ?? none(any)} ${from ?? none(any)}\n`;
			})
			.join("");
		const result = await git.run(cwd, args, { input });
		if (result.exitCode !== 0) {
			throw new GitError(args, result.exitCode, result.stderr);
		}
	}

	function moveBranch(
		cwd: string,
		{ branch, commit, from, note }: BranchMove,
	): Promise<void> {
		return changeRefs(cwd, [
			{ ref: `refs/heads/${branch}`, from, to: commit },
			...(note ? [{ ref: note.ref, from: note.from, to: commit }] : []),
		]);
	}

	async function moveBack(
		cwd: string,
		{ branch, commit, from, note }: BranchMove,
	): Promise<void> {
		await changeRefs(cwd, [
			{ ref: `refs/heads/${branch}`, from: commit, to: from },
			...(note ? [{ ref: note.ref, from: commit, to: note.from }] : []),
		]).catch((error) => {
			console.warn(`[projects] ${branch} was not put back: ${error}`);
		});
	}

	async function takeInCopy(
		worktreePath: string,
		move: BranchMove,
	): Promise<void> {
		const before =
			(await currentBranch(worktreePath)) ??
			(await resolveCommit(worktreePath));
		let moved = false;
		try {
			await gitOrThrow(git, worktreePath, [
				"checkout",
				"-q",
				"--detach",
				move.commit,
			]);
			await moveBranch(worktreePath, move);
			moved = true;
			await gitOrThrow(git, worktreePath, [
				"checkout",
				"-q",
				move.branch,
				"--",
			]);
		} catch (error) {
			if (moved) await moveBack(worktreePath, move);
			await git.run(worktreePath, ["checkout", "-q", before, "--"]);
			throw error;
		}
	}

	async function takeInNewCopy(
		repoPath: string,
		worktreePath: string,
		move: BranchMove,
	): Promise<void> {
		await mkdir(dirname(worktreePath), { recursive: true });
		let moved = false;
		try {
			await addWorktree(git, repoPath, [
				"-q",
				"--detach",
				worktreePath,
				move.commit,
			]);
			await moveBranch(worktreePath, move);
			moved = true;
			await gitOrThrow(git, worktreePath, [
				"checkout",
				"-q",
				move.branch,
				"--",
			]);
		} catch (error) {
			if (moved) await moveBack(repoPath, move);
			if (await lstat(worktreePath).catch(() => null)) {
				const args = ["worktree", "remove", "--force", worktreePath];
				await git.run(repoPath, args);
			}
			throw error;
		}
	}

	async function pullRunBranch(input: {
		repoPath: string;
		shortId: string;
		branch: string;
		commit: string;
		author?: { name: string; email: string };
	}): Promise<{ worktreePath: string; branch: string; baseRef: string }> {
		const { repoPath } = input;
		const branch = branchName(input.branch);
		const commit = objectId(input.commit);
		await gitOrThrow(git, repoPath, [
			"fetch",
			"-q",
			"origin",
			`+refs/heads/${branch}:refs/remotes/origin/${branch}`,
		]);
		const { worktreePath } = worktreeLocation(repoPath, input.shortId);
		const remote = `refs/remotes/origin/${branch}`;
		if (!(await isAncestor(repoPath, commit, remote))) {
			throw new Refusal("conflict", notOnRemote(branch));
		}
		const move = await moveOf(repoPath, input.shortId, branch, commit);
		const earlier = await earlierCopiesOn(repoPath, worktreePath, branch);
		const exists = await stat(worktreePath).catch(() => null);
		if (exists?.isDirectory()) {
			await removeStaleSessionFiles(worktreePath);
			const changes = await uncommittedChanges(worktreePath);
			if (changes.length > 0) {
				throw new DirtyWorktreeError(
					`The run's copy of the project on this device has changes that are not committed (${changesShown(changes)}). Commit or discard them there first.`,
				);
			}
			await freedFrom(repoPath, earlier, branch, () =>
				takeInCopy(worktreePath, move),
			);
		} else {
			await freedFrom(repoPath, earlier, branch, () =>
				takeInNewCopy(repoPath, worktreePath, move),
			);
			if (input.author)
				await setWorktreeAuthor(input.repoPath, worktreePath, input.author);
		}
		return { worktreePath, branch, baseRef: commit };
	}

	return { pushRunBranch, pullRunBranch };
}

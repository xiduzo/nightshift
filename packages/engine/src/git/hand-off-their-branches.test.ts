import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { join } from "node:path";
import { mustGit } from "../testing/test-support";
import { branchHasOtherWork } from "./hand-off";
import {
	commit,
	file,
	git,
	HAND_OFF_TIMEOUT_MS,
	handOffGround,
	own,
	shortId,
	take,
	tip,
} from "./test-support";
import { createWorktree, pushRunBranch } from "./worktrees";

setDefaultTimeout(HAND_OFF_TIMEOUT_MS);

type Ground = Awaited<ReturnType<typeof handOffGround>>;
let ground: Ground;
let sandbox: Ground["sandbox"];
let a: Ground["a"];
let b: Ground["b"];
let copyA: Ground["copyA"];
let copyB: Ground["copyB"];
let someone: Ground["someone"];
let mainMoves: Ground["mainMoves"];
beforeEach(async () => {
	ground = await handOffGround();
	({ sandbox, a, b, copyA, copyB, someone, mainMoves } = ground);
});
afterEach(async () => {
	await ground.sandbox.cleanup();
});

describe("a hand-off of a branch that others made or work on", () => {
	async function pr() {
		const there = await someone("main");
		await mustGit(there, ["checkout", "-q", "-b", "pr"]);
		await file(there, "pr.txt");
		await mustGit(there, ["push", "-q", "origin", "pr"]);
		return { there, theirs: await mustGit(there, ["rev-parse", "HEAD"]) };
	}
	async function rewritten(branch: string) {
		await file(copyA, "mine.txt");
		await take(b, await pushRunBranch(copyA, own));
		await commit(copyB, "--amend");
		const back = await pushRunBranch(copyB, own);
		await take(a, back);
		expect(await tip(a, branch)).toBe(back.commit);
	}
	const starts: Record<string, () => Promise<unknown>> = {
		"a pull request's branch, checked out": async () => {
			await pr();
			await mustGit(copyA, ["fetch", "-q", "origin"]);
			await mustGit(copyA, ["checkout", "-q", "pr"]);
		},
		"a branch fetched by its name": async () => {
			await pr();
			await mustGit(copyA, ["fetch", "-q", "origin", "pr:pr"]);
			await mustGit(copyA, ["checkout", "-q", "pr"]);
		},
		"a branch made, and checked out later": async () => {
			await mustGit(copyA, ["branch", "pr"]);
			await Bun.sleep(1_100);
			await mustGit(copyA, ["checkout", "-q", "pr"]);
		},
	};
	for (const [name, start] of Object.entries(starts)) {
		test(`${name}: goes there and back, rewritten`, async () => {
			await start();
			await rewritten("pr");
		});
	}

	test("a pull request's branch that the clone had from the start", async () => {
		await pr();
		const clone = join(sandbox.root, "from-start");
		await mustGit(sandbox.root, [
			"clone",
			"-q",
			join(sandbox.root, "origin.git"),
			clone,
		]);
		const copy = (await createWorktree({ repoPath: clone, shortId }))
			.worktreePath;
		await commit(copy);
		await take(b, await pushRunBranch(copy, own));
		await commit(copyB);
		await take(clone, await pushRunBranch(copyB, own));
		await mustGit(copy, ["checkout", "-q", "pr"]);
		await file(copy, "mine.txt");
		await take(b, await pushRunBranch(copy, own));
		await commit(copyB, "--amend");
		const back = await pushRunBranch(copyB, own);
		await take(clone, back);
		expect(await tip(clone, "pr")).toBe(back.commit);
	});

	test("a commit that the remote's branch had once, but not now, stays", async () => {
		const { theirs } = await pr();
		await mustGit(a, ["fetch", "-q", "origin"]);
		await mustGit(a, ["push", "-q", "-f", "origin", "main:pr"]);
		await mustGit(a, ["fetch", "-q", "origin"]);
		await mustGit(a, ["branch", "pr", theirs]);
		await mustGit(copyA, ["checkout", "-q", "pr"]);
		await file(copyA, "mine.txt");
		await take(b, await pushRunBranch(copyA, own));
		await git(copyB, "reset", "-q", "--hard", `${theirs}~1`);
		await commit(copyB);
		await expect(take(a, await pushRunBranch(copyB, own))).rejects.toThrow(
			branchHasOtherWork("pr"),
		);
		expect(await tip(a, "pr")).not.toBe(theirs);
		expect(await mustGit(a, ["branch", "--contains", theirs])).toContain("pr");
	});

	test("an empty branch moved on to the newest main goes there and back", async () => {
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await mainMoves();
		await mustGit(copyA, ["fetch", "-q", "origin"]);
		await git(copyA, "rebase", "-q", "origin/main");
		await rewritten("feat");
	});

	test("a move on to a person's commit is the run's only when another branch has it", async () => {
		for (const kept of [true, false]) {
			await mustGit(copyA, ["checkout", "-q", "-B", "feat", own]);
			await mustGit(copyA, ["checkout", "-q", "--detach"]);
			await mustGit(a, ["checkout", "-q", "-B", "x", own]);
			await file(a, `theirs-${kept}.txt`);
			const theirs = await tip(a, "x");
			await mustGit(a, ["checkout", "-q", "main"]);
			await mustGit(a, ["branch", "-f", "feat", theirs]);
			if (!kept) await mustGit(a, ["branch", "-D", "x"]);
			await mustGit(copyA, ["checkout", "-q", "feat"]);
			await file(copyA, `mine-${kept}.txt`);
			await take(b, await pushRunBranch(copyA, own));
			await git(copyB, "reset", "-q", "--hard", `${theirs}~1`);
			await commit(copyB);
			const back = await pushRunBranch(copyB, own);
			if (kept) {
				await take(a, back);
				expect(await tip(a, "x")).toBe(theirs);
			} else {
				await expect(take(a, back)).rejects.toThrow(branchHasOtherWork("feat"));
			}
			await mustGit(copyB, ["checkout", "-q", "--detach"]);
			await mustGit(b, ["branch", "-D", "feat"]);
		}
	});

	test("a move by a person that left a commit out is not the run's", async () => {
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await file(copyA, "one.txt");
		await mustGit(copyA, ["checkout", "-q", "--detach"]);
		await mustGit(a, ["branch", "-f", "feat", "main"]);
		await mustGit(copyA, ["checkout", "-q", "feat"]);
		await file(copyA, "two.txt");
		await take(b, await pushRunBranch(copyA, own));
		await commit(copyB, "--amend");
		await expect(take(a, await pushRunBranch(copyB, own))).rejects.toThrow(
			branchHasOtherWork("feat"),
		);
	});

	test("a commit that comes to a pull request's branch after it was made stays", async () => {
		const { there } = await pr();
		await mustGit(copyA, ["fetch", "-q", "origin"]);
		await mustGit(copyA, ["checkout", "-q", "pr"]);
		await file(copyA, "mine.txt");
		await file(there, "more.txt");
		await mustGit(there, ["push", "-q", "origin", "pr"]);
		await git(copyA, "pull", "-q", "--no-rebase", "--no-edit", "origin", "pr");
		await take(b, await pushRunBranch(copyA, own));
		await git(copyB, "reset", "-q", "--hard", "HEAD~2");
		await commit(copyB);
		await expect(take(a, await pushRunBranch(copyB, own))).rejects.toThrow(
			branchHasOtherWork("pr"),
		);
	});

	test("a person's branch with a commit of theirs after it was made stays", async () => {
		await mustGit(a, ["branch", "pr", own]);
		await mustGit(a, ["checkout", "-q", "pr"]);
		await file(a, "theirs.txt");
		await mustGit(a, ["checkout", "-q", "main"]);
		const theirs = await tip(a, "pr");
		await mustGit(copyA, ["checkout", "-q", "pr"]);
		await file(copyA, "mine.txt");
		await take(b, await pushRunBranch(copyA, own));
		await git(copyB, "reset", "-q", "--hard", `${theirs}~1`);
		await commit(copyB);
		await expect(take(a, await pushRunBranch(copyB, own))).rejects.toThrow(
			branchHasOtherWork("pr"),
		);
	});

	test("two branches of a person at one commit do not keep it for each other", async () => {
		await mustGit(a, ["checkout", "-q", "--detach"]);
		await file(a, "theirs.txt");
		const theirs = await mustGit(a, ["rev-parse", "HEAD"]);
		await mustGit(a, ["branch", "x", theirs]);
		await mustGit(a, ["branch", "y", theirs]);
		await mustGit(a, ["checkout", "-q", "main"]);
		for (const branch of ["x", "y"]) {
			await mustGit(copyA, ["checkout", "-q", branch]);
			await file(copyA, `${branch}.txt`);
			await take(b, await pushRunBranch(copyA, own));
			await git(copyB, "reset", "-q", "--hard", `${theirs}~1`);
			await commit(copyB);
			const back = await pushRunBranch(copyB, own);
			if (branch === "x") {
				await take(a, back);
			} else {
				await expect(take(a, back)).rejects.toThrow(branchHasOtherWork("y"));
			}
			await mustGit(copyA, ["checkout", "-q", own]);
		}
		expect(await mustGit(a, ["branch", "--contains", theirs])).toContain("y");
	});

	test("a commit that a tag has is kept by it", async () => {
		const there = await someone("main");
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await file(copyA, "one.txt");
		await git(copyA, "pull", "-q", "--no-rebase", "--no-edit", there, "main");
		await mustGit(a, ["tag", "their-work", "feat^2"]);
		await take(b, await pushRunBranch(copyA, own));
		await commit(copyB, "--amend");
		const back = await pushRunBranch(copyB, own);
		await take(a, back);
		expect(await tip(a, "feat")).toBe(back.commit);
	});

	test("a person's branch that it merged stays where it is", async () => {
		await mustGit(a, ["checkout", "-q", "-b", "theirs"]);
		await file(a, "theirs.txt");
		await mustGit(a, ["checkout", "-q", "main"]);
		const theirs = await tip(a, "theirs");
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await file(copyA, "one.txt");
		await git(copyA, "pull", "-q", "--no-rebase", "--no-edit", ".", "theirs");
		await take(b, await pushRunBranch(copyA, own));
		await git(copyB, "reset", "-q", "--hard", "HEAD~1");
		await take(a, await pushRunBranch(copyB, own));
		expect(await tip(a, "theirs")).toBe(theirs);
		await mustGit(copyA, ["checkout", "-q", "theirs"]);
		await git(copyA, "pull", "-q", "--ff", ".", "feat").catch(() => {});
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		await mustGit(copyA, [
			"push",
			"-q",
			"-f",
			"origin",
			`${sent.commit}~1:theirs`,
		]);
		await mustGit(a, ["push", "-q", "-f", "origin", "main:theirs"]);
		await expect(
			take(a, { branch: "theirs", commit: await tip(a, "main") }),
		).rejects.toThrow(branchHasOtherWork("theirs"));
	});
});

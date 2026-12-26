import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { existsSync } from "node:fs";
import { mustGit } from "../testing/test-support";
import { systemGit } from "./git";
import { createRunBranches } from "./run-branches";
import {
	commit,
	copies,
	gitWith,
	HAND_OFF_TIMEOUT_MS,
	handOffGround,
	own,
	refs,
	shortId,
	take,
	tip,
} from "./test-support";
import { keptRefsOf } from "./worktree-places";
import {
	currentBranch,
	pushRunBranch,
	restoreWorktree,
	uncommittedChanges,
} from "./worktrees";

setDefaultTimeout(HAND_OFF_TIMEOUT_MS);

type Ground = Awaited<ReturnType<typeof handOffGround>>;
let ground: Ground;
let a: Ground["a"];
let b: Ground["b"];
let copyA: Ground["copyA"];
let copyB: Ground["copyB"];
let handFeat: Ground["handFeat"];
let handFeatOnLater: Ground["handFeatOnLater"];
beforeEach(async () => {
	ground = await handOffGround();
	({ a, b, copyA, copyB, handFeat, handFeatOnLater } = ground);
});
afterEach(async () => {
	await ground.sandbox.cleanup();
});

describe("a hand-off that fails or meets a change while it moves", () => {
	test("a branch moves together with its note", async () => {
		await handFeat();
		await commit(copyA, "--amend");
		const again = await pushRunBranch(copyA, own);
		const before = await refs(b);
		const note = keptRefsOf(shortId).handed("feat");
		const theirs = await tip(b, "main");
		const racing = gitWith(async (_args, input) => {
			if (input !== "") await mustGit(b, ["update-ref", note, theirs]);
		});
		await expect(
			racing.pullRunBranch({ repoPath: b, shortId, ...again }),
		).rejects.toThrow();
		await mustGit(b, ["update-ref", note, await tip(b, "feat")]);
		expect(await refs(b)).toBe(before);
	});

	test("a branch that got commits after the move is not put back", async () => {
		for (const isNew of [true, false]) {
			if (isNew) await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
			else await take(b, await pushRunBranch(copyA, own));
			await commit(copyA);
			const sent = await pushRunBranch(copyA, own);
			let theirs = "";
			const fails = gitWith(async (args) => {
				if (args[0] !== "checkout" || args[2] !== "feat" || theirs !== "")
					return;
				theirs = await mustGit(b, [
					"-c",
					"user.name=Test",
					"-c",
					"user.email=test@nightshift.invalid",
					"commit-tree",
					"-p",
					"feat",
					"-m",
					"theirs",
					"feat^{tree}",
				]);
				await mustGit(b, ["update-ref", "refs/heads/feat", theirs]);
				throw new Error("no checkout");
			});
			await expect(
				fails.pullRunBranch({ repoPath: b, shortId, ...sent }),
			).rejects.toThrow("no checkout");
			expect(await tip(b, "feat")).toBe(theirs);
			await mustGit(b, ["worktree", "prune"]);
			if (existsSync(copyB)) await mustGit(b, ["worktree", "remove", copyB]);
			await mustGit(b, ["branch", "-D", "feat"]);
		}
	});

	test("a move that fails puts the branch back in the earlier run's copy", async () => {
		await handFeat();
		const later = "bbbbbbbb";
		const sent = await handFeatOnLater(later);
		let failed = false;
		const fails = gitWith(async (args) => {
			if (failed) return;
			if (args[0] === "checkout" && args[2] === "feat" && args[3] === "--") {
				failed = true;
				throw new Error("no checkout");
			}
		});
		await expect(
			fails.pullRunBranch({ repoPath: b, shortId: later, ...sent }),
		).rejects.toThrow("no checkout");
		expect(await currentBranch(copyB)).toBe("feat");
	});

	test("a commit that comes while it moves stays, and the copy is as it was", async () => {
		await handFeat();
		for (const withCopy of [true, false]) {
			if (!withCopy) await mustGit(b, ["worktree", "remove", copyB]);
			await commit(copyA);
			const sent = await pushRunBranch(copyA, own);
			const theirs = await mustGit(b, [
				"-c",
				"user.name=Test",
				"-c",
				"user.email=test@nightshift.invalid",
				"commit-tree",
				"-p",
				await tip(b, "feat"),
				"-m",
				"theirs",
				"feat^{tree}",
			]);
			const was = await tip(b, "feat");
			let done = false;
			const racing = gitWith(async (_args, input) => {
				if (done || !input.startsWith("update refs/heads/feat ")) return;
				done = true;
				await mustGit(b, ["update-ref", "refs/heads/feat", theirs]);
			});
			await expect(
				racing.pullRunBranch({ repoPath: b, shortId, ...sent }),
			).rejects.toThrow();
			expect(done).toBe(true);
			expect(await tip(b, "feat")).toBe(theirs);
			expect(existsSync(copyB)).toBe(withCopy);
			if (withCopy) {
				expect(await currentBranch(copyB)).toBe("feat");
				expect(await uncommittedChanges(copyB)).toEqual([]);
			}
			await mustGit(b, ["update-ref", "refs/heads/feat", was]);
		}
	});

	test("a new branch that comes while it moves stays", async () => {
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		const theirs = await tip(b, (await currentBranch(b)) as string);
		const racing = gitWith(async (_args, input) => {
			if (input.startsWith("update refs/heads/feat "))
				await mustGit(b, ["branch", "-f", "feat", theirs]);
		});
		await expect(
			racing.pullRunBranch({ repoPath: b, shortId, ...sent }),
		).rejects.toThrow();
		expect(await tip(b, "feat")).toBe(theirs);
		expect(existsSync(copyB)).toBe(false);
	});

	test("a move that fails at its end puts everything back", async () => {
		const fails = gitWith(async (args) => {
			if (args[0] === "checkout" && args[2] === "feat" && args[3] === "--")
				throw new Error("no checkout");
		});
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		let before = [await refs(b), await copies(b)];
		await expect(
			fails.pullRunBranch({ repoPath: b, shortId, ...sent }),
		).rejects.toThrow("no checkout");
		expect([await refs(b), await copies(b)]).toEqual(before);
		await mustGit(b, ["branch", "feat"]);
		await take(b, { branch: own, commit: await tip(a, own) });
		before = [await refs(b), await copies(b)];
		await expect(
			fails.pullRunBranch({ repoPath: b, shortId, ...sent }),
		).rejects.toThrow("no checkout");
		expect([await refs(b), await copies(b)]).toEqual(before);
		expect(await currentBranch(copyB)).toBe(own);
		await mustGit(copyB, ["checkout", "-q", "--detach"]);
		await expect(
			fails.pullRunBranch({ repoPath: b, shortId, ...sent }),
		).rejects.toThrow("no checkout");
		expect(await currentBranch(copyB)).toBeNull();
	});

	test("the cleanup removes what it noted, and a copy made again keeps it", async () => {
		const base = await mustGit(b, ["rev-parse", "HEAD"]);
		await mustGit(a, ["push", "-q", "origin", `${base}:refs/heads/feat`]);
		await take(b, { branch: "feat", commit: base });
		const { listKept, deleteRef } = createRunBranches(systemGit());
		const noted = (await listKept(b)).get(shortId) ?? [];
		expect(noted).toEqual([
			{ ref: keptRefsOf(shortId).handed("feat"), commit: base },
		]);
		await mustGit(b, ["worktree", "remove", copyB]);
		await restoreWorktree({
			repoPath: b,
			shortId,
			baseRef: await mustGit(b, ["rev-parse", "HEAD"]),
			workGone: null,
		});
		expect((await listKept(b)).get(shortId)).toEqual(noted);
		for (const { ref } of noted) await deleteRef(b, ref);
		expect(await listKept(b)).toEqual(new Map());
	});
});

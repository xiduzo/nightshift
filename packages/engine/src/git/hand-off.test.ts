import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { commitFile, mustGit } from "../testing/test-support";
import { systemGit } from "./git";
import { branchHasOtherWork, notOnRemote } from "./hand-off";
import { createRunBranches } from "./run-branches";
import {
	commit,
	copies,
	HAND_OFF_TIMEOUT_MS,
	handOffGround,
	own,
	refs,
	shortId,
	take,
	tip,
} from "./test-support";
import { worktreeLocation } from "./worktree-places";
import { currentBranch, pushRunBranch, uncommittedChanges } from "./worktrees";

setDefaultTimeout(HAND_OFF_TIMEOUT_MS);

type Ground = Awaited<ReturnType<typeof handOffGround>>;
let ground: Ground;
let sandbox: Ground["sandbox"];
let a: Ground["a"];
let b: Ground["b"];
let copyA: Ground["copyA"];
let copyB: Ground["copyB"];
let handFeat: Ground["handFeat"];
beforeEach(async () => {
	ground = await handOffGround();
	({ sandbox, a, b, copyA, copyB, handFeat } = ground);
});
afterEach(async () => {
	await ground.sandbox.cleanup();
});

describe("a hand-off of a branch the run made", () => {
	test("goes there and back, also when it was rewritten", async () => {
		const sent = await handFeat();
		expect(await currentBranch(copyB)).toBe("feat");
		expect(await tip(b, "feat")).toBe(sent.commit);
		await commit(copyB, "--amend");
		await commit(copyB);
		const back = await pushRunBranch(copyB, own);
		expect((await take(a, back)).worktreePath).toBe(copyA);
		expect(await tip(a, "feat")).toBe(back.commit);
		expect(await currentBranch(copyA)).toBe("feat");
		expect(await uncommittedChanges(copyA)).toEqual([]);
		await commit(copyA, "--amend");
		const again = await pushRunBranch(copyA, own);
		await take(b, again);
		expect(await tip(b, "feat")).toBe(again.commit);
		await commit(copyB, "--amend");
		await take(a, await pushRunBranch(copyB, own));
		await commit(copyA, "--amend");
		await take(b, await pushRunBranch(copyA, own));
		await mustGit(b, ["worktree", "remove", copyB]);
		await commit(copyA, "--amend");
		const last = await pushRunBranch(copyA, own);
		await take(b, last);
		expect(await tip(b, "feat")).toBe(last.commit);
		expect(await currentBranch(copyB)).toBe("feat");
	});

	test("also when it was rebased", async () => {
		await handFeat();
		await mustGit(copyB, ["checkout", "-q", "--detach", "origin/HEAD"]);
		await commitFile(copyB, "base.txt");
		const onto = await mustGit(copyB, ["rev-parse", "HEAD"]);
		await mustGit(copyB, ["checkout", "-q", "feat"]);
		await commitFile(copyB, "mine.txt");
		await mustGit(copyB, [
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@nightshift.invalid",
			"rebase",
			"-q",
			onto,
		]);
		const back = await pushRunBranch(copyB, own);
		await take(a, back);
		const next = await (async () => {
			await commit(copyA, "--amend");
			return pushRunBranch(copyA, own);
		})();
		await take(b, next);
		expect(await tip(b, "feat")).toBe(next.commit);
	});

	test("a branch that only gets more commits moves on", async () => {
		await mustGit(b, ["branch", "feat"]);
		const sent = await handFeat();
		expect(await tip(b, "feat")).toBe(sent.commit);
	});

	test("the run's own names move as the run says", async () => {
		for (const name of [own, `${own}-1-item`]) {
			await mustGit(copyA, ["checkout", "-q", "-B", name]);
			await commit(copyA);
			await take(b, await pushRunBranch(copyA, own));
			await commit(copyA, "--amend");
			const again = await pushRunBranch(copyA, own);
			await take(b, again);
			expect(await tip(b, name)).toBe(again.commit);
		}
	});

	test("the run's own names move whatever they were at, and are not noted", async () => {
		const item = `${own}-1-item`;
		for (const name of [own, item]) {
			await mustGit(b, ["checkout", "-q", "-b", name]);
			await commit(b);
			await mustGit(b, ["checkout", "-q", "main"]);
			await mustGit(copyA, ["checkout", "-q", "-B", name]);
			await commit(copyA);
			const sent = await pushRunBranch(copyA, own);
			await take(b, sent);
			expect(await tip(b, name)).toBe(sent.commit);
		}
		const { listKept } = createRunBranches(systemGit());
		expect([await listKept(a), await listKept(b)]).toEqual([
			new Map(),
			new Map(),
		]);
	});

	describe("the logs git keeps in the copy", () => {
		async function theirFeat(before: () => Promise<unknown>) {
			await mustGit(a, ["checkout", "-q", "-b", "feat"]);
			await commit(a);
			await mustGit(a, ["checkout", "-q", "main"]);
			const theirs = await tip(a, "feat");
			await before();
			await mustGit(copyA, ["checkout", "-q", "feat"]);
			await commit(copyA);
			await take(b, await pushRunBranch(copyA, own));
			await mustGit(copyB, ["reset", "-q", "--hard", `${theirs}~1`]);
			await commit(copyB);
			const back = await pushRunBranch(copyB, own);
			const was = await tip(a, "feat");
			await expect(take(a, back)).rejects.toThrow(branchHasOtherWork("feat"));
			expect(await tip(a, "feat")).toBe(was);
		}
		const branchLog = () => join(a, ".git", "logs", "refs", "heads", "feat");

		test("are known from the first commit of the branch only", async () => {
			await theirFeat(async () => {});
		});

		test("without their first lines do not make it the run's", async () => {
			await theirFeat(() => writeFile(branchLog(), ""));
		});

		test("that start later do not make it the run's", async () => {
			await theirFeat(() => rm(branchLog()));
		});
	});

	test("work that the remote's branch does not have is not taken", async () => {
		const sent = await handFeat();
		const theirs = await mustGit(b, [
			"-c",
			"user.name=Test",
			"-c",
			"user.email=test@nightshift.invalid",
			"commit-tree",
			"-p",
			sent.commit,
			"-m",
			"theirs",
			`${sent.commit}^{tree}`,
		]);
		for (const branch of ["feat", own]) {
			const before = [await refs(b), await copies(b)];
			await expect(take(b, { branch, commit: theirs })).rejects.toThrow(
				notOnRemote(branch),
			);
			expect([await refs(b), await copies(b)]).toEqual(before);
		}
		await commit(copyA);
		await pushRunBranch(copyA, own);
		await take(b, sent);
	});

	test("work that someone else replaced on the remote before it came is not taken", async () => {
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		const before = [await refs(b), await copies(b)];
		await mustGit(a, ["push", "-q", "-f", "origin", "main:feat"]);
		await expect(take(b, sent)).rejects.toThrow(notOnRemote("feat"));
		expect([await refs(b), await copies(b)]).toEqual(before);
		await take(b, await pushRunBranch(copyA, own));
		expect(await tip(b, "feat")).toBe(sent.commit);
	});

	test("a clone that is not deep takes the work, and hands it back", async () => {
		const shallow = join(sandbox.root, "shallow", "clone");
		await mkdir(join(sandbox.root, "shallow"));
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		await commit(copyA);
		await mustGit(sandbox.root, [
			"clone",
			"-q",
			"--depth",
			"1",
			`file://${join(sandbox.root, "origin.git")}`,
			shallow,
		]);
		const there = worktreeLocation(shallow, shortId).worktreePath;
		await take(shallow, await pushRunBranch(copyA, own));
		await commit(there, "--amend");
		const back = await pushRunBranch(there, own);
		await take(a, back);
		expect(await tip(a, "feat")).toBe(back.commit);
		await commit(copyA, "--amend");
		const again = await pushRunBranch(copyA, own);
		await take(shallow, again);
		expect(await tip(shallow, "feat")).toBe(again.commit);
	});

	test("the work on no branch goes on the run's own", async () => {
		await mustGit(copyA, ["checkout", "-q", "--detach"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		expect(sent.branch).toBe(own);
		await take(b, sent);
		expect(await tip(b, own)).toBe(sent.commit);
	});

	test("a hook that fails leaves no copy, and the branch as it was", async () => {
		const sent = await handFeat();
		await mustGit(b, ["worktree", "remove", copyB]);
		await writeFile(
			join(b, ".git", "hooks", "post-checkout"),
			"#!/bin/sh\nexit 1\n",
			{ mode: 0o755 },
		);
		await commit(copyA, "--amend");
		const again = await pushRunBranch(copyA, own);
		const before = [await refs(b), await copies(b)];
		await expect(take(b, again)).rejects.toThrow();
		expect([await refs(b), await copies(b)]).toEqual(before);
		expect(existsSync(copyB)).toBe(false);
		await rm(join(b, ".git", "hooks", "post-checkout"));
		await take(b, again);
		expect(await currentBranch(copyB)).toBe("feat");
		expect(sent.commit).not.toBe(again.commit);
	});

	test("what was at the place of the copy stays", async () => {
		const sent = await handFeat();
		await mustGit(b, ["worktree", "remove", copyB]);
		await writeFile(copyB, "a file\n");
		await expect(take(b, sent)).rejects.toThrow();
		expect(await readFile(copyB, "utf8")).toBe("a file\n");
	});

	test("a branch that a person removed there is taken again", async () => {
		await handFeat();
		await mustGit(copyB, ["checkout", "-q", "--detach"]);
		await mustGit(b, ["branch", "-D", "feat"]);
		for (let times = 0; times < 2; times++) {
			await commit(copyA, "--amend");
			const again = await pushRunBranch(copyA, own);
			await take(b, again);
			expect(await tip(b, "feat")).toBe(again.commit);
		}
	});

	test("a copy that is gone, but that git still knows, stays known", async () => {
		const sent = await handFeat();
		await rm(copyB, { recursive: true });
		const before = [await refs(b), await copies(b)];
		await expect(take(b, sent)).rejects.toThrow();
		expect([await refs(b), await copies(b)]).toEqual(before);
	});
});

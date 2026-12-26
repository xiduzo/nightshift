import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { existsSync } from "node:fs";
import { readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mustGit } from "../testing/test-support";
import { branchHasOtherWork, branchInUse, otherWork } from "./hand-off";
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
import {
	createWorktree,
	currentBranch,
	pushRunBranch,
	uncommittedChanges,
} from "./worktrees";

setDefaultTimeout(HAND_OFF_TIMEOUT_MS);

type Ground = Awaited<ReturnType<typeof handOffGround>>;
let ground: Ground;
let sandbox: Ground["sandbox"];
let a: Ground["a"];
let b: Ground["b"];
let copyA: Ground["copyA"];
let copyB: Ground["copyB"];
let handFeat: Ground["handFeat"];
let handFeatOnLater: Ground["handFeatOnLater"];
beforeEach(async () => {
	ground = await handOffGround();
	({ sandbox, a, b, copyA, copyB, handFeat, handFeatOnLater } = ground);
});
afterEach(async () => {
	await ground.sandbox.cleanup();
});

describe("a hand-off to a branch that has other work or another copy", () => {
	test("a branch there with commits of its own stays as it is", async () => {
		await mustGit(b, ["checkout", "-q", "-b", "feat"]);
		await commit(b);
		await mustGit(b, ["checkout", "-q", "-"]);
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		const before = [await refs(b), await copies(b)];
		await expect(take(b, sent)).rejects.toThrow(branchHasOtherWork("feat"));
		expect([await refs(b), await copies(b)]).toEqual(before);
		expect(existsSync(copyB)).toBe(false);
		await take(b, { branch: own, commit: await tip(a, own) });
		const then = [await refs(b), await copies(b)];
		await expect(take(b, sent)).rejects.toThrow(branchHasOtherWork("feat"));
		expect([await refs(b), await copies(b)]).toEqual(then);
		expect(await currentBranch(copyB)).toBe(own);
	});

	test("a branch there that got other commits since stays as it is", async () => {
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
		await mustGit(copyB, ["checkout", "-q", "--detach"]);
		await mustGit(b, ["update-ref", "refs/heads/feat", theirs]);
		await commit(copyA, "--amend");
		const again = await pushRunBranch(copyA, own);
		await expect(take(b, again)).rejects.toThrow(branchHasOtherWork("feat"));
		expect(await tip(b, "feat")).toBe(theirs);
		await mustGit(copyB, ["checkout", "-q", "feat"]);
		await commit(copyB);
		const mixed = await pushRunBranch(copyB, own);
		await mustGit(a, [
			"push",
			"-q",
			"-f",
			"origin",
			`${again.commit}:refs/heads/feat`,
		]);
		await expect(
			take(b, { branch: "feat", commit: again.commit }),
		).rejects.toThrow(branchHasOtherWork("feat"));
		expect(await tip(b, "feat")).toBe(mixed.commit);
	});

	test("a person's branch is never the run's, whatever the run took before", async () => {
		await mustGit(b, ["checkout", "-q", "-b", "feat"]);
		await commit(b);
		await mustGit(b, ["push", "-q", "origin", "feat"]);
		await mustGit(b, ["checkout", "-q", "-"]);
		const theirs = await tip(b, "feat");
		const other = await tip(a, own);
		await mustGit(a, ["fetch", "-q", "origin"]);
		await mustGit(b, ["branch", "copy", theirs]);
		await mustGit(b, ["push", "-q", "origin", "copy", `copy:${own}`]);
		await mustGit(b, ["branch", "-D", "copy"]);
		await take(b, { branch: own, commit: theirs });
		await take(b, { branch: "copy", commit: theirs });
		await take(b, { branch: "feat", commit: theirs });
		await pushRunBranch(copyB, own);
		await expect(take(b, { branch: "feat", commit: other })).rejects.toThrow(
			branchHasOtherWork("feat"),
		);
		expect(await tip(b, "feat")).toBe(theirs);
	});

	test("another run does not take over what this run handed on, and the refusal names this run", async () => {
		await handFeat();
		await mustGit(copyB, ["checkout", "-q", "--detach"]);
		await commit(copyA, "--amend");
		const sent = await pushRunBranch(copyA, own);
		await expect(take(b, sent, "bbbbbbbb")).rejects.toThrow(
			branchHasOtherWork("feat", shortId),
		);
	});

	test("a branch that an earlier run still has open in its copy refuses the next run, and the refusal names the earlier run", async () => {
		await handFeat();
		const later = "bbbbbbbb";
		const copyLater = (await createWorktree({ repoPath: a, shortId: later }))
			.worktreePath;
		await mustGit(copyLater, ["checkout", "-q", "-b", "feat-again"]);
		await commit(copyLater);
		const made = await mustGit(copyLater, ["rev-parse", "HEAD"]);
		await mustGit(a, ["push", "-q", "-f", "origin", `${made}:refs/heads/feat`]);
		const before = [await refs(b), await copies(b)];
		const refused = await take(
			b,
			{ branch: "feat", commit: made },
			later,
		).catch((error: unknown) => error);
		expect(refused).toMatchObject({
			kind: "conflict",
			message:
				'The branch "feat" on this device has commits that the run does not have. The run abcdef12 has them.',
		});
		expect(otherWork((refused as Error).message)).toEqual({
			branch: "feat",
			shortId,
		});
		expect([await refs(b), await copies(b)]).toEqual(before);
	});

	test("a refusal for a branch that no run has names the branch and no run", () => {
		expect(otherWork(branchHasOtherWork("feat"))).toEqual({
			branch: "feat",
			shortId: null,
		});
		expect(otherWork(branchInUse("feat"))).toBeNull();
	});

	test("the copy is the same one through a link to the clone's folder", async () => {
		await handFeat();
		const link = join(sandbox.root, "linked");
		await symlink(join(sandbox.root, "there"), link);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		await take(join(link, "clone"), sent);
		expect(await tip(b, "feat")).toBe(sent.commit);
	});

	test("a branch a person has open in another folder stays as it is", async () => {
		await mustGit(b, ["checkout", "-q", "-b", "feat"]);
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await commit(copyA);
		const sent = await pushRunBranch(copyA, own);
		const before = [await refs(b), await copies(b)];
		await expect(take(b, sent)).rejects.toThrow(branchInUse("feat"));
		expect([await refs(b), await copies(b)]).toEqual(before);
		expect(await uncommittedChanges(b)).toEqual([]);
	});

	test("a branch that an earlier run's copy has open goes to the next run, and that copy keeps its commit and files", async () => {
		const first = await handFeat();
		await writeFile(join(copyB, "notes.txt"), "kept");
		const later = "bbbbbbbb";
		const sent = await handFeatOnLater(later);
		const result = await take(b, sent, later);
		expect(await tip(b, "feat")).toBe(sent.commit);
		expect(await currentBranch(result.worktreePath)).toBe("feat");
		expect(await currentBranch(copyB)).toBeNull();
		expect(await mustGit(copyB, ["rev-parse", "HEAD"])).toBe(first.commit);
		expect(await readFile(join(copyB, "notes.txt"), "utf8")).toBe("kept");
	});

	test("a branch that a removed copy of an earlier run had open goes to the next run", async () => {
		await handFeat();
		await rm(copyB, { recursive: true, force: true });
		const later = "bbbbbbbb";
		const sent = await handFeatOnLater(later);
		await take(b, sent, later);
		expect(await tip(b, "feat")).toBe(sent.commit);
	});
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Refusal } from "@nightshift/refusal";
import { itemBranchName } from "../contract";
import {
	commitFile,
	createSandbox,
	mustGit,
	type Sandbox,
} from "../testing/test-support";
import { systemGit } from "./git";
import { createRunBranches } from "./run-branches";
import { keptRefsOf } from "./worktree-places";
import {
	baseDiverged,
	baseNotFetched,
	branchExists,
	checkoutBranch,
	createAndCheckoutBranch,
	createWorktree,
	createWorktrees,
	currentBranch,
	freeBranchName,
	listBranches,
	pullRunBranch,
	pushRunBranch,
	resolveRepoTopLevel,
	restoreWorktree,
	uncommittedChanges,
} from "./worktrees";

let sandbox: Sandbox;
beforeEach(async () => {
	sandbox = await createSandbox();
});
afterEach(async () => {
	await sandbox.cleanup();
});

describe("resolveRepoTopLevel", () => {
	test("accepts the top level of a repository", async () => {
		expect(await resolveRepoTopLevel(sandbox.repoPath)).toBe(sandbox.repoPath);
	});

	test("rejects a directory that is not a repository", async () => {
		const plain = join(sandbox.root, "plain");
		await mkdir(plain);
		await expect(resolveRepoTopLevel(plain)).rejects.toThrow(
			"is not a git repository",
		);
	});

	test("rejects a path that does not exist", async () => {
		await expect(
			resolveRepoTopLevel(join(sandbox.root, "missing")),
		).rejects.toThrow("does not exist");
	});

	test("rejects a subdirectory of a repository", async () => {
		const sub = join(sandbox.repoPath, "sub");
		await mkdir(sub);
		await expect(resolveRepoTopLevel(sub)).rejects.toThrow(
			"not the top folder",
		);
	});
});

describe("createWorktree", () => {
	test("adds a sibling worktree on a new branch from HEAD", async () => {
		const head = await mustGit(sandbox.repoPath, ["rev-parse", "HEAD"]);
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "abcd1234",
		});
		expect(worktree).toEqual({
			worktreePath: join(sandbox.root, "repo.nightshift", "abcd1234"),
			branch: "nightshift/abcd1234",
			baseRef: head,
		});
		expect(existsSync(join(worktree.worktreePath, "README.md"))).toBe(true);
		expect(
			await mustGit(worktree.worktreePath, [
				"rev-parse",
				"--abbrev-ref",
				"HEAD",
			]),
		).toBe("nightshift/abcd1234");
	});

	test("given runs that start at once in one clone, when each has its Person, then each copy commits in that Person's name", async () => {
		const ids = Array.from({ length: 8 }, (_, i) => `once000${i}`);
		const copies = await Promise.all(
			ids.map((shortId) =>
				createWorktree({
					repoPath: sandbox.repoPath,
					shortId,
					author: { name: shortId, email: `${shortId}@example.com` },
				}),
			),
		);
		const emails = await Promise.all(
			copies.map(({ worktreePath }) =>
				mustGit(worktreePath, ["config", "--get", "user.email"]),
			),
		);
		expect(emails).toEqual(ids.map((id) => `${id}@example.com`));
	});

	test("given runs that start at once in one clone, then git adds their copies one at a time", async () => {
		const system = systemGit();
		let adding = 0;
		let most = 0;
		const { createWorktree: create } = createWorktrees({
			...system,
			async run(cwd, args, options) {
				if (args[0] !== "worktree" || args[1] !== "add")
					return system.run(cwd, args, options);
				most = Math.max(most, ++adding);
				try {
					return await system.run(cwd, args, options);
				} finally {
					adding--;
				}
			},
		});
		const ids = Array.from({ length: 8 }, (_, i) => `one0000${i}`);
		const copies = await Promise.all(
			ids.map((shortId) => create({ repoPath: sandbox.repoPath, shortId })),
		);
		expect(copies.map((copy) => copy.branch)).toEqual(
			ids.map((id) => `nightshift/${id}`),
		);
		expect(most).toBe(1);
	});

	test("given a clone that has per-worktree config, when a run starts while its config is locked, then the run gets its copy", async () => {
		const author = { name: "Bo", email: "bo@example.com" };
		const { repoPath } = sandbox;
		await createWorktree({ repoPath, shortId: "lock0001", author });
		await writeFile(join(repoPath, ".git", "config.lock"), "");
		const copy = await createWorktree({
			repoPath,
			shortId: "lock0002",
			author,
		});
		expect(
			await mustGit(copy.worktreePath, ["config", "--get", "user.email"]),
		).toBe("bo@example.com");
	});

	test("resolves an explicit base ref to a commit", async () => {
		const first = await mustGit(sandbox.repoPath, ["rev-parse", "HEAD"]);
		await commitFile(sandbox.repoPath, "second.txt");
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "base0001",
			baseRef: "HEAD~1",
		});
		expect(worktree.baseRef).toBe(first);
		expect(existsSync(join(worktree.worktreePath, "second.txt"))).toBe(false);
	});

	test("rejects an unknown base ref", async () => {
		await expect(
			createWorktree({
				repoPath: sandbox.repoPath,
				shortId: "nope0001",
				baseRef: "does-not-exist",
			}),
		).rejects.toThrow('The branch or commit "does-not-exist"');
	});
});

describe("createWorktree from a branch a remote has", () => {
	let remotePath: string;
	let otherPath: string;

	async function pushFromElsewhere(name: string): Promise<string> {
		await commitFile(otherPath, name);
		await mustGit(otherPath, ["push", "-q", "origin", "main"]);
		return mustGit(otherPath, ["rev-parse", "HEAD"]);
	}

	const head = (ref = "HEAD") => mustGit(sandbox.repoPath, ["rev-parse", ref]);

	beforeEach(async () => {
		remotePath = join(sandbox.root, "remote.git");
		otherPath = join(sandbox.root, "other");
		await mustGit(sandbox.root, ["init", "-q", "--bare", remotePath]);
		await mustGit(sandbox.repoPath, ["remote", "add", "origin", remotePath]);
		await mustGit(sandbox.repoPath, ["push", "-q", "-u", "origin", "main"]);
		await mustGit(sandbox.root, [
			"clone",
			"-q",
			"-b",
			"main",
			remotePath,
			otherPath,
		]);
	});

	async function personsRefs() {
		return {
			main: await head("refs/heads/main"),
			originMain: await head("refs/remotes/origin/main"),
			checkedOut: await currentBranch(sandbox.repoPath),
			changes: await uncommittedChanges(sandbox.repoPath),
		};
	}

	async function expectNoFetchRefLeft() {
		const refs = await mustGit(sandbox.repoPath, [
			"for-each-ref",
			"refs/nightshift",
		]);
		expect(refs).toBe("");
	}

	test("starts at the remote's commit when the remote is ahead", async () => {
		const before = await personsRefs();
		const newest = await pushFromElsewhere("merged.txt");
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "ahead001",
			baseRef: "main",
		});
		expect(worktree.baseRef).toBe(newest);
		expect(worktree.warning).toBeUndefined();
		expect(existsSync(join(worktree.worktreePath, "merged.txt"))).toBe(true);
		expect(await personsRefs()).toEqual(before);
		await expectNoFetchRefLeft();
	});

	test("fetches from origin for a branch without an upstream", async () => {
		await mustGit(sandbox.repoPath, ["branch", "--unset-upstream", "main"]);
		const newest = await pushFromElsewhere("merged.txt");
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "noup0001",
			baseRef: "main",
		});
		expect(worktree.baseRef).toBe(newest);
		expect(worktree.warning).toBeUndefined();
	});

	test("a remote-tracking base ref starts at the remote's commit too", async () => {
		const newest = await pushFromElsewhere("merged.txt");
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "track001",
			baseRef: "origin/main",
		});
		expect(worktree.baseRef).toBe(newest);
		expect(worktree.warning).toBeUndefined();
	});

	test("starts at the local commit when the local branch is ahead", async () => {
		await commitFile(sandbox.repoPath, "unpushed.txt");
		const local = await head();
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "local001",
			baseRef: "main",
		});
		expect(worktree.baseRef).toBe(local);
		expect(worktree.warning).toBeUndefined();
	});

	test("starts at the local commit with a warning when the two went apart", async () => {
		await pushFromElsewhere("merged.txt");
		await commitFile(sandbox.repoPath, "unpushed.txt");
		const before = await personsRefs();
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "apart001",
			baseRef: "main",
		});
		expect(worktree.baseRef).toBe(before.main);
		expect(worktree.warning).toBe(baseDiverged("main"));
		expect(await personsRefs()).toEqual(before);
		await expectNoFetchRefLeft();
	});

	test("starts at the local commit with a warning when the remote cannot be reached", async () => {
		await mustGit(sandbox.repoPath, [
			"remote",
			"set-url",
			"origin",
			join(sandbox.root, "gone.git"),
		]);
		const local = await head();
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "gone0001",
			baseRef: "main",
		});
		expect(worktree.baseRef).toBe(local);
		expect(worktree.warning).toBe(baseNotFetched("main"));
	});

	test("a commit or a tag as base ref fetches nothing", async () => {
		const local = await head();
		await mustGit(sandbox.repoPath, ["tag", "v1"]);
		await mustGit(sandbox.repoPath, [
			"remote",
			"set-url",
			"origin",
			join(sandbox.root, "gone.git"),
		]);
		for (const [shortId, baseRef] of [
			["sha00001", local],
			["tag00001", "v1"],
		] as const) {
			const worktree = await createWorktree({
				repoPath: sandbox.repoPath,
				shortId,
				baseRef,
			});
			expect(worktree.baseRef).toBe(local);
			expect(worktree.warning).toBeUndefined();
		}
	});

	test("a branch only this clone has fetches nothing", async () => {
		await mustGit(sandbox.repoPath, ["branch", "only-here"]);
		await mustGit(sandbox.repoPath, [
			"remote",
			"set-url",
			"origin",
			join(sandbox.root, "gone.git"),
		]);
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "here0001",
			baseRef: "only-here",
		});
		expect(worktree.baseRef).toBe(await head());
		expect(worktree.warning).toBeUndefined();
	});
});

describe("listBranches", () => {
	test("lists local and remote branches, without the remote's HEAD", async () => {
		await mustGit(sandbox.repoPath, ["branch", "feature/a"]);
		const head = await mustGit(sandbox.repoPath, ["rev-parse", "HEAD"]);
		await mustGit(sandbox.repoPath, [
			"update-ref",
			"refs/remotes/origin/main",
			head,
		]);
		await mustGit(sandbox.repoPath, [
			"symbolic-ref",
			"refs/remotes/origin/HEAD",
			"refs/remotes/origin/main",
		]);
		const branches = await listBranches(sandbox.repoPath);
		expect(branches.current).toBe("main");
		expect(branches.local.toSorted()).toEqual(["feature/a", "main"]);
		expect(branches.remote).toEqual(["origin/main"]);
	});
});

describe("item branches", () => {
	test("create, check out, find a free name, and refuse a dirty worktree", async () => {
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "abcd1234",
		});
		const wt = worktree.worktreePath;
		const name = itemBranchName("abcd1234", { id: "1", title: "a" });
		expect(await freeBranchName(wt, name)).toBe(name);
		await createAndCheckoutBranch(wt, name, worktree.branch);
		expect(await currentBranch(wt)).toBe(name);
		expect(await branchExists(wt, name)).toBe(true);
		expect(await freeBranchName(wt, name)).toBe(`${name}-2`);

		await commitFile(wt, "one.txt");
		await checkoutBranch(wt, worktree.branch);
		expect(await currentBranch(wt)).toBe(worktree.branch);
		expect(existsSync(join(wt, "one.txt"))).toBe(false);

		await Bun.write(join(wt, "loose.txt"), "x");
		expect(await uncommittedChanges(wt)).toEqual(["?? loose.txt"]);
		await expect(
			createAndCheckoutBranch(wt, `${name}-2`, name),
		).rejects.toThrow("Night Shift does not commit for you");
		await expect(checkoutBranch(wt, name)).rejects.toThrow("loose.txt");
		expect(await currentBranch(wt)).toBe(worktree.branch);
		expect(await branchExists(wt, `${name}-2`)).toBe(false);

		await mustGit(wt, ["checkout", "-q", "--detach"]);
		expect(await currentBranch(wt)).toBeNull();
	});
});

describe("restoreWorktree", () => {
	const branches = createRunBranches(systemGit());
	let base: string;
	beforeEach(async () => {
		const origin = join(sandbox.root, "origin.git");
		await mustGit(sandbox.root, ["init", "-q", "--bare", origin]);
		await mustGit(sandbox.repoPath, ["remote", "add", "origin", origin]);
		await mustGit(sandbox.repoPath, ["push", "-q", "origin", "main"]);
		base = await mustGit(sandbox.repoPath, ["rev-parse", "HEAD"]);
	});

	const restore = (workGone: string | null = null) =>
		restoreWorktree({
			repoPath: sandbox.repoPath,
			shortId: "abcd1234",
			baseRef: base,
			workGone,
		});

	async function goneCopy(options: { push?: boolean; deleteBranch?: boolean }) {
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "abcd1234",
		});
		await commitFile(worktree.worktreePath, "one.txt");
		const tip = await mustGit(worktree.worktreePath, ["rev-parse", "HEAD"]);
		if (options.push) {
			await mustGit(worktree.worktreePath, [
				"push",
				"-q",
				"origin",
				worktree.branch,
			]);
		}
		await branches.removeWorktree(sandbox.repoPath, worktree.worktreePath);
		if (options.deleteBranch) {
			await branches.deleteBranch(sandbox.repoPath, worktree.branch);
		}
		return { ...worktree, tip };
	}

	test("a copy that is there stays as it is", async () => {
		await createWorktree({ repoPath: sandbox.repoPath, shortId: "abcd1234" });
		expect(await restore()).toBeNull();
	});

	test("from the run's branch on this computer", async () => {
		const gone = await goneCopy({});
		expect(await restore()).toEqual({
			worktreePath: gone.worktreePath,
			branch: gone.branch,
			baseRef: base,
			from: "branch",
		});
		expect(await mustGit(gone.worktreePath, ["rev-parse", "HEAD"])).toBe(
			gone.tip,
		);
		expect(await currentBranch(gone.worktreePath)).toBe(gone.branch);
	});

	test("from the work the cleanup kept, with the changes it did not commit; the kept refs go", async () => {
		const worktree = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "abcd1234",
		});
		await commitFile(worktree.worktreePath, "one.txt");
		await Bun.write(join(worktree.worktreePath, "loose.txt"), "x");
		const tip = await mustGit(worktree.worktreePath, ["rev-parse", "HEAD"]);
		const refs = keptRefsOf("abcd1234");
		const copy = await branches.commitChanges(worktree.worktreePath, "kept");
		await branches.keep(sandbox.repoPath, refs.copy, copy);
		await branches.keep(sandbox.repoPath, refs.branch(worktree.branch), tip);
		await branches.removeWorktree(sandbox.repoPath, worktree.worktreePath, {
			force: true,
		});
		await branches.deleteBranch(sandbox.repoPath, worktree.branch);

		expect((await restore())?.from).toBe("kept");
		expect(await mustGit(worktree.worktreePath, ["rev-parse", "HEAD"])).toBe(
			copy,
		);
		expect(existsSync(join(worktree.worktreePath, "loose.txt"))).toBe(true);
		expect(await currentBranch(worktree.worktreePath)).toBe(worktree.branch);
		expect(await branches.listKept(sandbox.repoPath)).toEqual(new Map());
	});

	test("from a kept branch of the run, with its Item Branches back too", async () => {
		const gone = await goneCopy({});
		const item = "nightshift/abcd1234-1-login";
		await mustGit(sandbox.repoPath, ["branch", item, gone.branch]);
		const refs = keptRefsOf("abcd1234");
		await branches.keep(sandbox.repoPath, refs.branch(gone.branch), gone.tip);
		await branches.keep(sandbox.repoPath, refs.branch(item), gone.tip);
		await branches.deleteBranch(sandbox.repoPath, gone.branch);
		await branches.deleteBranch(sandbox.repoPath, item);

		expect((await restore())?.from).toBe("kept");
		expect(await mustGit(gone.worktreePath, ["rev-parse", "HEAD"])).toBe(
			gone.tip,
		);
		expect(await branchExists(sandbox.repoPath, item)).toBe(true);
		expect(await branches.listKept(sandbox.repoPath)).toEqual(new Map());
	});

	test("from the run's branch on origin when nothing was kept", async () => {
		const gone = await goneCopy({ push: true, deleteBranch: true });
		expect((await restore())?.from).toBe("origin");
		expect(await mustGit(gone.worktreePath, ["rev-parse", "HEAD"])).toBe(
			gone.tip,
		);
	});

	test("from the commit the run started from when nothing is anywhere", async () => {
		const gone = await goneCopy({ deleteBranch: true });
		expect((await restore())?.from).toBe("base");
		expect(await mustGit(gone.worktreePath, ["rev-parse", "HEAD"])).toBe(base);
		expect(await currentBranch(gone.worktreePath)).toBe(gone.branch);
	});

	test("refuses to start again from nothing when the cleanup freed the kept work", async () => {
		const gone = await goneCopy({ deleteBranch: true });
		const words = "The work of this run is gone.";
		const refused = await restore(words).catch((error: unknown) => error);
		expect(refused).toBeInstanceOf(Refusal);
		expect((refused as Refusal).message).toBe(words);
		expect(existsSync(gone.worktreePath)).toBe(false);
	});

	test("starts again from the run's branch on origin when the cleanup freed the kept work", async () => {
		const gone = await goneCopy({ push: true, deleteBranch: true });
		expect((await restore("The work of this run is gone."))?.from).toBe(
			"origin",
		);
		expect(await mustGit(gone.worktreePath, ["rev-parse", "HEAD"])).toBe(
			gone.tip,
		);
	});
});

describe("the names a call gives git", () => {
	let head: string;
	let copy: string;
	const shortId = "abcdef12";
	beforeEach(async () => {
		const origin = join(sandbox.root, "origin.git");
		await mustGit(sandbox.root, ["init", "-q", "--bare", origin]);
		await mustGit(sandbox.repoPath, ["remote", "add", "origin", origin]);
		const made = await createWorktree({ repoPath: sandbox.repoPath, shortId });
		copy = made.worktreePath;
		head = made.baseRef;
		await mustGit(copy, ["push", "-q", "origin", made.branch]);
	});
	const refs = () =>
		mustGit(sandbox.repoPath, [
			"for-each-ref",
			"--format=%(objectname) %(refname)",
		]);

	test("an item's branch starts at a revision, and has a branch's name", async () => {
		const before = await refs();
		for (const base of ["-f", "--track", "-q", "", ["main"]]) {
			await expect(
				createAndCheckoutBranch(copy, "nightshift/abcdef12-1", base as string),
			).rejects.toThrow("not a branch or a commit");
		}
		for (const name of ["-f", "a:b", ["b"]]) {
			await expect(
				createAndCheckoutBranch(copy, name as string, head),
			).rejects.toThrow("not the name of a branch");
			await expect(freeBranchName(copy, name as string)).rejects.toThrow(
				"not the name of a branch",
			);
			await expect(checkoutBranch(copy, name as string)).rejects.toThrow(
				"not the name of a branch",
			);
		}
		expect(await refs()).toBe(before);
		await createAndCheckoutBranch(copy, "nightshift/abcdef12-1", "HEAD");
		expect(await currentBranch(copy)).toBe("nightshift/abcdef12-1");
	});

	test("a hand-off names one branch, and its commit by its id", async () => {
		const before = await refs();
		for (const name of ["", "x:refs/heads/y", "-f", "*"]) {
			await expect(pushRunBranch(copy, name)).rejects.toThrow(
				"not the name of a branch",
			);
			await expect(
				pullRunBranch({
					repoPath: sandbox.repoPath,
					shortId,
					branch: name,
					commit: head,
				}),
			).rejects.toThrow("not the name of a branch");
		}
		for (const commit of ["-f", "--track", "HEAD", ""]) {
			await expect(
				pullRunBranch({
					repoPath: sandbox.repoPath,
					shortId,
					branch: "nightshift/abcdef12",
					commit,
				}),
			).rejects.toThrow("not the id of a git object");
		}
		expect(await refs()).toBe(before);
		const sent = await pushRunBranch(copy, "nightshift/abcdef12");
		expect(sent).toEqual({ commit: head, branch: "nightshift/abcdef12" });
		expect(
			await pullRunBranch({ repoPath: sandbox.repoPath, shortId, ...sent }),
		).toEqual({ worktreePath: copy, branch: sent.branch, baseRef: head });
	});

	test("a run's base and its author are what they say", async () => {
		for (const baseRef of ["--all", "-f", "--since=yesterday", "--git-dir"]) {
			await expect(
				createWorktree({
					repoPath: sandbox.repoPath,
					shortId: "bbbbbbbb",
					baseRef,
				}),
			).rejects.toThrow("does not exist in this project");
		}
		const named = await createWorktree({
			repoPath: sandbox.repoPath,
			shortId: "cccccccc",
			author: { name: "--unset", email: "--global" },
		});
		expect(
			await mustGit(named.worktreePath, ["config", "--get", "user.name"]),
		).toBe("--unset");
	});
});

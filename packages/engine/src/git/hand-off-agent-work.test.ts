import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setDefaultTimeout,
	test,
} from "bun:test";
import { mustGit } from "../testing/test-support";
import { branchHasOtherWork } from "./hand-off";
import {
	commit,
	file,
	git,
	HAND_OFF_TIMEOUT_MS,
	handOffGround,
	own,
	take,
	tip,
} from "./test-support";
import { pushRunBranch } from "./worktrees";

setDefaultTimeout(HAND_OFF_TIMEOUT_MS);

type Ground = Awaited<ReturnType<typeof handOffGround>>;
let ground: Ground;
let a: Ground["a"];
let b: Ground["b"];
let copyA: Ground["copyA"];
let copyB: Ground["copyB"];
let someone: Ground["someone"];
let mainMoves: Ground["mainMoves"];
beforeEach(async () => {
	ground = await handOffGround();
	({ a, b, copyA, copyB, someone, mainMoves } = ground);
});
afterEach(async () => {
	await ground.sandbox.cleanup();
});

describe("a hand-off of what an agent did on the branch it made", () => {
	const work: Record<string, () => Promise<unknown>> = {
		"pull --rebase": async () => {
			await mainMoves();
			await git(copyA, "pull", "-q", "--rebase", "origin", "main");
		},
		"a pull that merges": async () => {
			await mainMoves();
			await git(
				copyA,
				"pull",
				"-q",
				"--no-rebase",
				"--no-edit",
				"origin",
				"main",
			);
		},
		"reset --soft to its base, and a commit": async () => {
			await git(copyA, "reset", "-q", "--soft", "HEAD~2");
			await git(copyA, "commit", "-q", "-m", "one");
		},
		"a new name": () => git(copyA, "branch", "-m", "feat", "topic"),
	};
	for (const [name, does] of Object.entries(work)) {
		test(`${name}: goes there and back, rewritten`, async () => {
			await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
			await file(copyA, "one.txt");
			await file(copyA, "two.txt");
			await does();
			await take(b, await pushRunBranch(copyA, own));
			await commit(copyB, "--amend");
			const back = await pushRunBranch(copyB, own);
			await take(a, back);
			expect(await tip(a, back.branch)).toBe(back.commit);
		});
	}

	async function withoutPulled(pull: () => Promise<unknown>) {
		await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
		await file(copyA, "one.txt");
		const base = await tip(b, "main");
		await pull();
		await file(copyA, "two.txt");
		const tipA = await tip(a, "feat");
		await take(b, await pushRunBranch(copyA, own));
		await git(copyB, "reset", "-q", "--hard", base);
		await commit(copyB, "--amend");
		const back = await pushRunBranch(copyB, own);
		await expect(take(a, back)).rejects.toThrow(branchHasOtherWork("feat"));
		expect(await tip(a, "feat")).toBe(tipA);
	}

	for (const how of ["--no-rebase", "--rebase"]) {
		test(`a commit that only a folder has stays (pull ${how})`, async () => {
			await withoutPulled(async () => {
				const there = await someone("main");
				await git(copyA, "pull", "-q", how, "--no-edit", there, "main");
			});
		});

		test(`a commit that someone put on the remote's branch stays (pull ${how})`, async () => {
			await withoutPulled(async () => {
				await mustGit(copyA, ["push", "-q", "origin", "feat"]);
				const there = await someone("feat");
				await mustGit(there, ["push", "-q", "origin", "feat"]);
				await git(copyA, "pull", "-q", how, "--no-edit", "origin", "feat");
			});
		});
	}

	for (const [name, keeps] of Object.entries({
		"names of the run": async (theirs: string) => {
			await mustGit(a, ["branch", `${own}-keep`, theirs]);
			await mustGit(a, ["push", "-q", "origin", `${own}-keep`]);
		},
		"a branch it handed on": async (theirs: string) => {
			await mustGit(a, ["tag", "their-work", theirs]);
			await mustGit(copyA, ["checkout", "-q", "-b", "other"]);
			await mustGit(copyA, ["reset", "-q", "--hard", theirs]);
			await pushRunBranch(copyA, own);
			await mustGit(copyA, ["checkout", "-q", own]);
			await mustGit(a, ["tag", "-d", "their-work"]);
		},
	})) {
		test(`a commit that only ${name} has stays`, async () => {
			const there = await someone("main");
			await mustGit(a, ["fetch", "-q", there, "main"]);
			await keeps(await mustGit(a, ["rev-parse", "FETCH_HEAD"]));
			await withoutPulled(() =>
				git(copyA, "pull", "-q", "--no-rebase", "--no-edit", there, "main"),
			);
		});
	}

	for (const gone of [false, true]) {
		test(`from the run's own branch, with work of another computer${gone ? ", that went" : ""}`, async () => {
			await commit(copyA);
			await take(b, await pushRunBranch(copyA, own));
			await commit(copyB);
			await take(a, await pushRunBranch(copyB, own));
			await mustGit(copyA, ["checkout", "-q", "-b", "feat"]);
			await commit(copyA);
			if (gone) await mustGit(a, ["branch", "-D", own]);
			else await mustGit(a, ["update-ref", "-d", `refs/remotes/origin/${own}`]);
			await take(b, await pushRunBranch(copyA, own));
			await commit(copyB, "--amend");
			const back = await pushRunBranch(copyB, own);
			await take(a, back);
			expect(await tip(a, "feat")).toBe(back.commit);
		});
	}
});

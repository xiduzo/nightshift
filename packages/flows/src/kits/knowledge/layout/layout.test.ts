import { describe, expect, test } from "bun:test";
import { $ } from "bun";
import {
	ACCEPTED_LEARNINGS_DIR,
	IS_PROPOSED_LEARNING_SHELL,
	isHiddenFromReaders,
	isKnowledgeOwnFolder,
	isProposedLearning,
	isQuestionSetPath,
	KNOWLEDGE_INDEX_FILE,
	KNOWLEDGE_OWN_FOLDERS_WORDS,
	KNOWLEDGE_RECONCILE_FILE,
	KNOWLEDGE_SEARCH_FILE,
	KNOWLEDGE_STAGING_SUFFIX,
	knowledgeFoldersOf,
	NOT_TOPICS_FILE,
	PROPOSED_LEARNINGS_DIR,
	proposedLearningAt,
	proposedLearningFileName,
	proposedLearningOf,
	QUESTION_SET_FILE,
	RETIRED_LEARNINGS_DIR,
	toldLearningFileName,
} from "./layout";
import {
	acceptedLearningDir,
	isLearningScope,
	keptLearningPath,
	LEARNING_SCOPE_DIR_SHELL,
	type LearningScope,
	learningScopeAt,
	retiredLearningPath,
	sameLearningScope,
	scopeLine,
	scopeOfLine,
} from "./learning-scope";

describe("the layout of the knowledge folder", () => {
	// On the disk of every Device, in the Space's document and in copied kits.
	test("keeps the names that are already out there", () => {
		expect({
			PROPOSED_LEARNINGS_DIR,
			ACCEPTED_LEARNINGS_DIR,
			RETIRED_LEARNINGS_DIR,
			NOT_TOPICS_FILE,
			QUESTION_SET_FILE,
			KNOWLEDGE_INDEX_FILE,
			KNOWLEDGE_SEARCH_FILE,
			KNOWLEDGE_RECONCILE_FILE,
			KNOWLEDGE_STAGING_SUFFIX,
			KNOWLEDGE_OWN_FOLDERS_WORDS,
		}).toEqual({
			PROPOSED_LEARNINGS_DIR: "learnings/proposed",
			ACCEPTED_LEARNINGS_DIR: "learnings/accepted",
			RETIRED_LEARNINGS_DIR: "learnings/retired",
			QUESTION_SET_FILE: "evals/questions.json",
			NOT_TOPICS_FILE: "evals/not-topics.json",
			KNOWLEDGE_INDEX_FILE: "INDEX.md",
			KNOWLEDGE_SEARCH_FILE: ".search.sqlite",
			KNOWLEDGE_RECONCILE_FILE: ".reconciled.json",
			KNOWLEDGE_STAGING_SUFFIX: ".part",
			KNOWLEDGE_OWN_FOLDERS_WORDS: "learnings and evals are Night Shift's own.",
		});
	});

	test.each([
		// Path, a source may not fill it, nobody reads it.
		["learnings", true, false],
		["learnings/proposed", true, true],
		["learnings/proposed/run-1.s1.md", true, true],
		// The one folder where the two answers part.
		["learnings/accepted", true, false],
		["learnings/accepted/run-1.s1.md", true, false],
		// The folders of the scopes are in it: a source fills none, and agents read them.
		["learnings/accepted/flows", true, false],
		["learnings/accepted/flows/nightly/run-1.md", true, false],
		[
			"learnings/accepted/flows/nightly/nodes/review/fix/told-ada.md",
			true,
			false,
		],
		// What a person retired: no source fills it, and nobody reads it.
		["learnings/retired", true, true],
		["learnings/retired/told-ada.md", true, true],
		["learnings/retired/flows/nightly/nodes/review/fix/run-1.md", true, true],
		["learnings/retired-old/a.md", true, false],
		["evals", true, true],
		["evals/questions.json", true, true],
		["books", false, false],
		// A name that only starts like one of them is not in it.
		["learnings-old", false, false],
		["evalsuite/a.md", false, false],
		["learnings/proposed-old/a.md", true, false],
	])("%s: own %p, hidden %p", (path, own, hidden) => {
		expect(isKnowledgeOwnFolder(path)).toBe(own);
		expect(isHiddenFromReaders(path)).toBe(hidden);
	});

	test("tells a proposed learning's file from its folder, and from the question set", () => {
		expect(isProposedLearning(PROPOSED_LEARNINGS_DIR)).toBe(true);
		expect(proposedLearningAt(PROPOSED_LEARNINGS_DIR)).toBeNull();
		expect(proposedLearningAt("learnings/proposed/run-1.s1.md")).toEqual({
			id: "run-1.s1.md",
			runId: "run-1",
			stepId: "s1",
		});
		expect(proposedLearningAt("learnings/proposed/run-1.md")).toEqual({
			id: "run-1.md",
			runId: "run-1",
			stepId: null,
		});
		for (const path of [
			"learnings/proposed/deep/run-1.md",
			"learnings/proposed/run-1.txt",
			"learnings/proposed/my notes.md",
			"learnings/accepted/run-1.md",
			"run-1.md",
		]) {
			expect(proposedLearningAt(path)).toBeNull();
		}
		expect(isQuestionSetPath(QUESTION_SET_FILE)).toBe(true);
		expect(isQuestionSetPath("learnings/proposed/run-1.md")).toBe(false);
	});

	test("names a step's proposed learnings, and reads the name back", () => {
		const both = proposedLearningFileName({ runId: "run-1", stepId: "s_1" });
		expect(both).toBe("run-1.s_1.md");
		expect(proposedLearningOf(both)).toEqual({
			runId: "run-1",
			stepId: "s_1",
		});
		const old = proposedLearningFileName({ runId: "run-1" });
		expect(old).toBe("run-1.md");
		expect(proposedLearningOf(old)).toEqual({ runId: "run-1", stepId: null });
	});

	test("refuses a name that could leave the folder", () => {
		expect(() => proposedLearningFileName({ runId: "../x" })).toThrow(
			'"../x" is not an id.',
		);
		expect(() =>
			proposedLearningFileName({ runId: "run-1", stepId: "a/b" }),
		).toThrow('"a/b" is not an id.');
		for (const name of ["run-1", "../x.md", ".md", "a.b.c.md", "a.b/c.md"]) {
			expect(proposedLearningOf(name)).toBeNull();
		}
	});

	test("the shell's rule for a proposed learning's name is the same as this one", async () => {
		const parts = [
			"a",
			"Z9",
			"run-1",
			"s_1",
			"-",
			"_",
			".",
			"..",
			" ",
			"/",
			"é",
			"*",
			"$",
			"'",
			"\n",
			"md",
			".md",
			".MD",
		];
		const names = new Set<string>(["", ".", ".md", "..md", "a.b.c.md"]);
		for (const first of parts) {
			for (const second of parts) {
				names.add(`${first}${second}`);
				names.add(`${first}${second}.md`);
				for (const third of parts) {
					names.add(`${first}.${second}.${third}`);
					names.add(`${first}${second}${third}.md`);
				}
			}
		}
		const all = [...names];
		/** The shell's answer for each name, in order. */
		const answers = async (some: string[]): Promise<string[]> => {
			const proc = Bun.spawn(
				[
					"/bin/sh",
					"-c",
					`${IS_PROPOSED_LEARNING_SHELL}
for name in "$@"; do
	if is_proposed_learning "$name"; then echo yes; else echo no; fi
done`,
					"sh",
					...some,
				],
				{ stdout: "pipe" },
			);
			const out = await new Response(proc.stdout).text();
			expect(await proc.exited).toBe(0);
			return out.trim().split("\n");
		};
		// In parts: a shell function call copies all the arguments of its caller.
		const lines: string[] = [];
		for (let at = 0; at < all.length; at += 500) {
			lines.push(...(await answers(all.slice(at, at + 500))));
		}
		expect(lines).toHaveLength(all.length);
		const differ = all.filter(
			(name, i) => (lines[i] === "yes") !== (proposedLearningOf(name) !== null),
		);
		expect(differ).toEqual([]);
		// The test proves something only when both answers occur.
		expect(lines).toContain("yes");
		expect(lines).toContain("no");
	});

	test("gives every folder that holds a file, at any depth, sorted", () => {
		expect(
			knowledgeFoldersOf([
				"README.md",
				"research/papers/2013-gem.md",
				"books/graham.md",
				"research/replications/gem.md",
				"learnings/accepted/costs.md",
			]),
		).toEqual([
			"books",
			"learnings",
			"learnings/accepted",
			"research",
			"research/papers",
			"research/replications",
		]);
	});
});

describe("the file of the notes one person told", () => {
	test("is named by the person, with nothing that could leave the folder", () => {
		expect(toldLearningFileName("u_Ab-12")).toBe("told-u_Ab-12.md");
		expect(toldLearningFileName("../x y")).toBe("told----x-y.md");
		expect(toldLearningFileName("")).toBe("told-person.md");
		expect(toldLearningFileName("..")).toBe("told-person.md");
		expect(toldLearningFileName("a".repeat(100))).toBe(
			`told-${"a".repeat(64)}.md`,
		);
	});
});

describe("the scope of a learning", () => {
	test("the folders of the scopes are folders an Agent node may pick, at each depth", () => {
		expect(
			knowledgeFoldersOf([
				"learnings/accepted/told-ada.md",
				"learnings/accepted/flows/nightly/nodes/review/fix/run-1.md",
			]),
		).toEqual([
			"learnings",
			"learnings/accepted",
			"learnings/accepted/flows",
			"learnings/accepted/flows/nightly",
			"learnings/accepted/flows/nightly/nodes",
			"learnings/accepted/flows/nightly/nodes/review",
			"learnings/accepted/flows/nightly/nodes/review/fix",
		]);
	});

	const project: LearningScope = { kind: "project" };
	const flow: LearningScope = { kind: "flow", flow: "nightly-check" };
	const node: LearningScope = {
		kind: "node",
		flow: "nightly-check",
		node: "review/fix_it",
	};

	// On the disk of every Device, in the Space's document and in copied kits.
	test("keeps the folders and the lines that are already out there", () => {
		expect([project, flow, node].map(acceptedLearningDir)).toEqual([
			"learnings/accepted",
			"learnings/accepted/flows/nightly-check",
			"learnings/accepted/flows/nightly-check/nodes/review/fix_it",
		]);
		expect([project, flow, node].map(scopeLine)).toEqual([
			"",
			"  For the flow nightly-check.",
			"  For the node review/fix_it of the flow nightly-check.",
		]);
	});

	test.each([
		["learnings/accepted/run-1.s1.md", project],
		["learnings/accepted/told-ada.md", project],
		["learnings/accepted/flows/nightly-check/run-1.md", flow],
		["learnings/accepted/flows/nightly-check/nodes/review/fix_it/a.md", node],
		[
			"learnings/accepted/flows/nightly-check/nodes/check/told-ada.md",
			{ kind: "node", flow: "nightly-check", node: "check" },
		],
		// A folder that is no flow's or node's: of the project, as before scopes.
		["learnings/accepted/old/a.md", project],
		["learnings/accepted/flows/a.md", project],
		["learnings/accepted/flows/Not_A_Flow/a.md", project],
		["learnings/accepted/flows/nightly-check/other/a.md", project],
		["learnings/accepted/flows/nightly-check/nodes/a.md", project],
		["learnings/accepted/flows/nightly-check/nodes/Bad/a.md", project],
	])("%s is of %j", (path, scope) => {
		expect(learningScopeAt(path)).toEqual(scope as LearningScope);
	});

	test("a path that is no kept file has no scope", () => {
		for (const path of [
			"learnings/accepted",
			"learnings/accepted/",
			"learnings/proposed/run-1.md",
			"learnings/accepted-old/a.md",
			"learnings/accepted//a.md",
			"wiki/Home.md",
		]) {
			expect(learningScopeAt(path)).toBeNull();
		}
	});

	test("a retired note keeps the path of its scope, so a restore puts it back", () => {
		for (const kept of [
			"learnings/accepted/told-ada.md",
			"learnings/accepted/flows/nightly-check/run-1.md",
			"learnings/accepted/flows/nightly-check/nodes/review/fix_it/a.md",
		]) {
			const retired = retiredLearningPath(kept);
			expect(retired).toBe(kept.replace("/accepted/", "/retired/"));
			expect(keptLearningPath(retired ?? "")).toBe(kept);
		}
		for (const path of [
			"learnings/accepted",
			"learnings/accepted/",
			"learnings/accepted/../x.md",
			"learnings/accepted/.hidden.md",
			"learnings/accepted//a.md",
			"learnings/accepted/a.txt",
			"learnings/proposed/run-1.md",
			"learnings/retired/a.md",
		]) {
			expect(retiredLearningPath(path)).toBeNull();
		}
		expect(keptLearningPath("learnings/accepted/a.md")).toBeNull();
		expect(keptLearningPath("learnings/retired/../a.md")).toBeNull();
	});

	test("reads its line back, and no other line", () => {
		for (const scope of [flow, node]) {
			expect(scopeOfLine(scopeLine(scope))).toEqual(scope);
		}
		for (const line of [
			"",
			"- For the flow nightly-check.",
			"For the flow nightly-check.",
			"  For the flow ../x.",
			"  For the flow nightly-check",
			"  For the node ../x of the flow nightly-check.",
			"  For the node a//b of the flow nightly-check.",
			"  Kept by Ada on 2026-11-16.",
		]) {
			expect(scopeOfLine(line)).toBeNull();
		}
	});

	test("refuses a flow or a node that could leave the folder", () => {
		for (const scope of [
			{ kind: "flow", flow: "../x" },
			{ kind: "flow", flow: "" },
			{ kind: "flow", flow: "a/b" },
			{ kind: "node", flow: "nightly", node: "../x" },
			{ kind: "node", flow: "nightly", node: "a//b" },
			{ kind: "node", flow: "nightly", node: "" },
			{ kind: "node", flow: "nightly", node: "A" },
		] as LearningScope[]) {
			expect(isLearningScope(scope)).toBe(false);
			expect(() => acceptedLearningDir(scope)).toThrow();
			expect(() => scopeLine(scope)).toThrow();
		}
	});

	test("two scopes are the same when they name the same folder", () => {
		expect(sameLearningScope(node, { ...node })).toBe(true);
		expect(sameLearningScope(flow, node)).toBe(false);
		expect(sameLearningScope(project, flow)).toBe(false);
	});

	test("the shell of the review kit names the same folders, and none for any other line", async () => {
		const dirOf = async (line: string) =>
			(
				await $`sh -c ${`${LEARNING_SCOPE_DIR_SHELL}\nlearning_scope_dir "$1"`} sh ${line}`.text()
			).trim();
		const under = (scope: LearningScope) =>
			acceptedLearningDir(scope).slice("learnings/accepted/".length);
		expect(await dirOf(scopeLine(flow))).toBe(under(flow));
		expect(await dirOf(scopeLine(node))).toBe(under(node));
		for (const line of [
			"- A note.",
			"  For the flow ../x.",
			"  For the node ../x of the flow nightly-check.",
			"  For the node a/../b of the flow nightly-check.",
			"  For the flow nightly-check. And more",
			"  Kept by Ada on 2026-11-16.",
		]) {
			expect(await dirOf(line)).toBe("");
		}
	});
});

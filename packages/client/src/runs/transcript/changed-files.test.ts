import { describe, expect, test } from "bun:test";
import {
	addsFiles,
	changedFiles,
	fileTree,
	touchesFiles,
} from "./changed-files";

const ROOT = "/work/copies/run-1";

describe("changedFiles", () => {
	test("is empty when the step changed nothing", () => {
		expect(
			changedFiles([{ name: "Read", input: { file_path: `${ROOT}/a.ts` } }]),
		).toEqual([]);
	});

	test("reads Claude Code's Edit, MultiEdit and Write, relative to the project", () => {
		const files = changedFiles(
			[
				{
					name: "Edit",
					input: {
						file_path: `${ROOT}/src/a.ts`,
						old_string: "one",
						new_string: "two",
					},
				},
				{
					name: "MultiEdit",
					input: {
						file_path: `${ROOT}/src/a.ts`,
						edits: [
							{ old_string: "x", new_string: "y" },
							{ old_string: "p", new_string: "q" },
						],
					},
				},
				{
					name: "Write",
					input: { file_path: `${ROOT}/src/new.ts`, content: "hello" },
					result: `File created successfully at: ${ROOT}/src/new.ts`,
				},
				{
					name: "Write",
					input: { file_path: `${ROOT}/README.md`, content: "all new" },
					result: `The file ${ROOT}/README.md has been updated successfully.`,
				},
			],
			ROOT,
		);
		expect(files).toEqual([
			{
				path: "README.md",
				status: "edited",
				changes: [{ kind: "write", content: "all new" }],
			},
			{
				path: "src/a.ts",
				status: "edited",
				changes: [
					{ kind: "edit", before: "one", after: "two" },
					{ kind: "edit", before: "x", after: "y" },
					{ kind: "edit", before: "p", after: "q" },
				],
			},
			{
				path: "src/new.ts",
				status: "added",
				changes: [{ kind: "write", content: "hello" }],
			},
		]);
	});

	test("a failed call changed nothing", () => {
		expect(
			changedFiles([
				{
					name: "Edit",
					input: { file_path: "a.ts", old_string: "a", new_string: "b" },
					failed: true,
				},
			]),
		).toEqual([]);
	});

	test("reads OpenCode's edit and write, and keeps a path outside the project", () => {
		const files = changedFiles(
			[
				{
					name: "edit",
					input: {
						filePath: "/elsewhere/b.ts",
						oldString: "a",
						newString: "b",
					},
				},
				{ name: "write", input: { filePath: "./c.ts", content: "c" } },
			],
			ROOT,
		);
		expect(files.map((file) => [file.path, file.status])).toEqual([
			["/elsewhere/b.ts", "edited"],
			["c.ts", "added"],
		]);
	});

	test("reads an apply_patch patch: add, update with a move, delete", () => {
		const patchText = [
			"*** Begin Patch",
			"*** Add File: docs/new.md",
			"+# New",
			"+text",
			"*** Update File: src/old.ts",
			"*** Move to: src/moved.ts",
			"@@ function a()",
			"-return 1;",
			"+return 2;",
			" }",
			"*** Delete File: gone.txt",
			"*** End Patch",
		].join("\n");
		expect(
			changedFiles([{ name: "apply_patch", input: { patchText } }]),
		).toEqual([
			{
				path: "docs/new.md",
				status: "added",
				changes: [{ kind: "write", content: "# New\ntext" }],
			},
			{ path: "gone.txt", status: "deleted", changes: [{ kind: "delete" }] },
			{
				path: "src/moved.ts",
				status: "edited",
				changes: [
					{
						kind: "patch",
						diff: "@@ function a()\n-return 1;\n+return 2;\n }",
					},
				],
			},
		]);
	});

	test("reads Codex's file_change, which names the files only", () => {
		expect(
			changedFiles(
				[
					{
						name: "file_change",
						input: {
							changes: [
								{ path: `${ROOT}/a.ts`, kind: "update" },
								{ path: `${ROOT}/b.ts`, kind: "add" },
								{ path: `${ROOT}/c.ts`, kind: "delete" },
							],
						},
					},
				],
				ROOT,
			).map((file) => [file.path, file.status]),
		).toEqual([
			["a.ts", "edited"],
			["b.ts", "added"],
			["c.ts", "deleted"],
		]);
	});

	test("reads an ACP edit from the diffs in its answer", () => {
		const files = changedFiles([
			{
				name: "edit",
				input: { title: "Edit a.ts" },
				result: JSON.stringify([
					{ type: "diff", path: "a.ts", oldText: "1", newText: "2" },
					{ type: "diff", path: "b.ts", oldText: null, newText: "new" },
				]),
			},
		]);
		expect(files).toEqual([
			{
				path: "a.ts",
				status: "edited",
				changes: [{ kind: "edit", before: "1", after: "2" }],
			},
			{
				path: "b.ts",
				status: "added",
				changes: [{ kind: "write", content: "new" }],
			},
		]);
	});
});

describe("changedFiles with what the run's copy of the project says", () => {
	const edit = (path: string, before: string, after: string) => ({
		name: "Edit",
		input: { file_path: path, old_string: before, new_string: after },
	});

	test("a Command step: every file git lists, with its whole diff, by a command", () => {
		expect(
			changedFiles([], ROOT, {
				files: [
					{
						path: "src/gen.ts",
						status: "added",
						added: 1,
						removed: 0,
						patch: "@@ -0,0 +1 @@\n+export {};",
					},
					{
						path: "logo.png",
						status: "modified",
						added: 0,
						removed: 0,
						binary: true,
					},
					{
						path: "bun.lock",
						status: "modified",
						added: 40,
						removed: 2,
						truncated: true,
					},
				],
			}),
		).toEqual([
			{
				path: "bun.lock",
				status: "edited",
				changes: [],
				lines: { added: 40, removed: 2 },
				cut: true,
				byCommand: true,
			},
			{
				path: "logo.png",
				status: "edited",
				changes: [],
				lines: { added: 0, removed: 0 },
				binary: true,
				byCommand: true,
			},
			{
				path: "src/gen.ts",
				status: "added",
				changes: [{ kind: "patch", diff: "@@ -0,0 +1 @@\n+export {};" }],
				lines: { added: 1, removed: 0 },
				byCommand: true,
			},
		]);
	});

	test("a file the agent edited keeps its edits; git decides its status and gives the whole diff", () => {
		const files = changedFiles(
			[
				edit(`${ROOT}/a.ts`, "one", "two"),
				edit(`${ROOT}/a.ts`, "x", "y"),
				{
					name: "Write",
					input: { file_path: `${ROOT}/b.ts`, content: "b" },
					result: "The file has been updated successfully.",
				},
			],
			ROOT,
			{
				files: [
					{
						path: "a.ts",
						status: "modified",
						added: 2,
						removed: 2,
						patch: "@@ a",
					},
					{
						path: "b.ts",
						status: "added",
						added: 1,
						removed: 0,
						patch: "@@ b",
					},
					{
						path: "c.ts",
						status: "deleted",
						added: 0,
						removed: 3,
						patch: "@@ c",
					},
				],
			},
		);
		expect(files).toEqual([
			{
				path: "a.ts",
				status: "edited",
				changes: [
					{ kind: "edit", before: "one", after: "two" },
					{ kind: "edit", before: "x", after: "y" },
				],
				diff: "@@ a",
				lines: { added: 2, removed: 2 },
			},
			{
				path: "b.ts",
				status: "added",
				changes: [{ kind: "write", content: "b" }],
				diff: "@@ b",
				lines: { added: 1, removed: 0 },
			},
			{
				path: "c.ts",
				status: "deleted",
				changes: [{ kind: "patch", diff: "@@ c" }],
				lines: { added: 0, removed: 3 },
				byCommand: true,
			},
		]);
	});

	test("a rename joins the edits of the old path; a Codex change that names the file only shows the diff", () => {
		const files = changedFiles(
			[
				edit(`${ROOT}/old.ts`, "a", "b"),
				{
					name: "file_change",
					input: { changes: [{ path: `${ROOT}/codex.ts`, kind: "update" }] },
				},
			],
			ROOT,
			{
				files: [
					{
						path: "codex.ts",
						status: "modified",
						added: 1,
						removed: 1,
						patch: "@@ x",
					},
					{
						path: "new.ts",
						oldPath: "old.ts",
						status: "renamed",
						added: 1,
						removed: 1,
						patch: "@@ y",
					},
				],
			},
		);
		expect(files).toEqual([
			{
				path: "codex.ts",
				status: "edited",
				changes: [{ kind: "patch", diff: "@@ x" }],
				lines: { added: 1, removed: 1 },
			},
			{
				path: "new.ts",
				oldPath: "old.ts",
				status: "renamed",
				changes: [{ kind: "edit", before: "a", after: "b" }],
				diff: "@@ y",
				lines: { added: 1, removed: 1 },
			},
		]);
	});

	test("an edit outside the project, or one changed back, stays as the tools say", () => {
		const files = changedFiles(
			[edit("/tmp/notes.md", "a", "b"), edit(`${ROOT}/back.ts`, "a", "a")],
			ROOT,
			{ files: [] },
		);
		expect(files.map((file) => [file.path, file.status])).toEqual([
			["/tmp/notes.md", "edited"],
			["back.ts", "edited"],
		]);
	});

	test("a step on another computer: its absolute paths still meet git's", () => {
		const files = changedFiles(
			[edit("/elsewhere/copies/run-1/src/a.ts", "a", "b")],
			ROOT,
			{
				files: [
					{
						path: "src/a.ts",
						status: "modified",
						added: 1,
						removed: 1,
						patch: "@@",
					},
				],
			},
		);
		expect(files).toHaveLength(1);
		expect(files[0]).toMatchObject({ path: "src/a.ts", diff: "@@" });
		expect(files[0]?.byCommand).toBeUndefined();
	});

	test("an absolute path joins the first file git names that it ends with", () => {
		const files = changedFiles(
			[edit("/elsewhere/b/a.ts", "a", "b"), edit("/other/x/b/a.ts", "c", "d")],
			ROOT,
			{
				files: [
					{ path: "b/a.ts", status: "modified", added: 1, removed: 1 },
					{ path: "a.ts", status: "modified", added: 1, removed: 1 },
				],
			},
		);
		expect(files.map((file) => [file.path, file.changes])).toEqual([
			["a.ts", []],
			[
				"b/a.ts",
				[
					{ kind: "edit", before: "a", after: "b" },
					{ kind: "edit", before: "c", after: "d" },
				],
			],
		]);
	});
});

describe("touchesFiles", () => {
	test("is true for an edit, a write and a patch", () => {
		expect(
			touchesFiles({
				name: "Edit",
				input: { file_path: "a.kt", old_string: "a", new_string: "b" },
			}),
		).toBe(true);
		expect(
			touchesFiles({
				name: "Write",
				input: { file_path: "a.kt", content: "hello" },
			}),
		).toBe(true);
		expect(
			touchesFiles({
				name: "apply_patch",
				input: {
					patch: "*** Begin Patch\n*** Delete File: a.kt\n*** End Patch",
				},
			}),
		).toBe(true);
	});

	test("is false for a read, a command and an edit without its input", () => {
		expect(touchesFiles({ name: "Read", input: { file_path: "a.kt" } })).toBe(
			false,
		);
		expect(touchesFiles({ name: "Bash", input: { command: "ls" } })).toBe(
			false,
		);
		expect(touchesFiles({ name: "Edit" })).toBe(false);
	});
});

describe("addsFiles", () => {
	const write = (result?: string) => ({
		name: "Write",
		input: { file_path: `${ROOT}/src/a.kt`, content: "hello" },
		...(result === undefined ? {} : { result }),
	});

	test("reads Claude Code's answer to Write, as Changed files does", () => {
		const made = write(`File created successfully at: ${ROOT}/src/a.kt`);
		expect(addsFiles(made)).toBe(true);
		expect(changedFiles([made], ROOT)[0]?.status).toBe("added");
		const updated = write(`The file ${ROOT}/src/a.kt has been updated.`);
		expect(addsFiles(updated)).toBe(false);
		expect(changedFiles([updated], ROOT)[0]?.status).toBe("edited");
	});

	test("takes a write the harness says nothing more of as a new file", () => {
		expect(addsFiles(write())).toBe(true);
	});

	test("is false for an edit, a failed write and a read", () => {
		expect(
			addsFiles({
				name: "Edit",
				input: { file_path: "a.kt", old_string: "a", new_string: "b" },
			}),
		).toBe(false);
		expect(addsFiles({ ...write(), failed: true })).toBe(false);
		expect(addsFiles({ name: "Read", input: { file_path: "a.kt" } })).toBe(
			false,
		);
	});

	test("is true for a patch that only adds files", () => {
		const patch = (body: string) => ({
			name: "apply_patch",
			input: { patch: `*** Begin Patch\n${body}\n*** End Patch` },
		});
		expect(addsFiles(patch("*** Add File: a.kt\n+hello"))).toBe(true);
		expect(
			addsFiles(
				patch("*** Add File: a.kt\n+hello\n*** Update File: b.kt\n-x\n+y"),
			),
		).toBe(false);
	});
});

describe("fileTree", () => {
	test("folders before files, and a lone folder chain joins into one row", () => {
		const tree = fileTree([
			{ path: "README.md" },
			{ path: "src/features/runs/a.ts" },
			{ path: "src/features/runs/b.ts" },
			{ path: "src/index.ts" },
			{ path: "docs/guide/intro.md" },
		]);
		expect(tree.map((node) => [node.kind, node.name, node.path])).toEqual([
			["folder", "docs/guide", "docs/guide"],
			["folder", "src", "src"],
			["file", "README.md", "README.md"],
		]);
		const src = tree[1];
		if (src?.kind !== "folder") throw new Error("src is a folder");
		expect(
			src.children.map((node) => [node.kind, node.name, node.path]),
		).toEqual([
			["folder", "features/runs", "src/features/runs"],
			["file", "index.ts", "src/index.ts"],
		]);
	});
});

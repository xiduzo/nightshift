import { describe, expect, test } from "bun:test";
import { knowledgePathsNamed, usesByFile } from "./file-use";

const FOLDER = "/data/Night Shift/knowledge/p1";
const BRACED = ["$", "{NS_KNOWLEDGE}"].join("");

describe("the knowledge paths a tool call names", () => {
	test("a Claude Code session reads the map, a file and searches the folder", () => {
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Read",
				input: { file_path: `${FOLDER}/INDEX.md` },
			}),
		).toEqual(["INDEX.md"]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Read",
				input: { file_path: `${FOLDER}/wiki/Refund rules.md`, limit: 40 },
			}),
		).toEqual(["wiki/Refund rules.md"]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Grep",
				input: { pattern: "refund", path: FOLDER, output_mode: "content" },
			}),
		).toEqual([""]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Glob",
				input: { pattern: `${FOLDER}/wiki/**/*.md` },
			}),
		).toEqual(["wiki"]);
	});

	test("a Claude Code command names the folder in quotes, escaped or by its variable", () => {
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Bash",
				input: {
					command: `grep -ril refund "${FOLDER}/wiki" | head; cat "${FOLDER}/pages/prices.md"`,
				},
			}),
		).toEqual(["wiki", "pages/prices.md"]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Bash",
				input: { command: "ls /data/Night\\ Shift/knowledge/p1/work\\ items/" },
			}),
		).toEqual(["work items"]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Bash",
				input: {
					command: `cat "$NS_KNOWLEDGE/INDEX.md" && ls ${BRACED}`,
				},
			}),
		).toEqual(["INDEX.md", ""]);
	});

	test("a command names a folder under the home folder with ~ or $HOME", () => {
		const home =
			"/Users/ada/Library/Application Support/Night Shift/knowledge/p1";
		expect(
			knowledgePathsNamed(home, {
				name: "Bash",
				input: {
					command:
						'cat ~/Library/Application\\ Support/Night\\ Shift/knowledge/p1/INDEX.md; ls "$HOME/Library/Application Support/Night Shift/knowledge/p1/wiki"',
				},
			}),
		).toEqual(["INDEX.md", "wiki"]);
		expect(
			knowledgePathsNamed(home, {
				name: "Bash",
				input: {
					command: "ls ~/Library/Application\\ Support/Other/knowledge/p1",
				},
			}),
		).toEqual([]);
	});

	test("a Codex session names the folder in the words of a shell call", () => {
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "shell",
				input: {
					command: ["bash", "-lc", `rg -n "refund" '${FOLDER}' | head -20`],
				},
			}),
		).toEqual([""]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "exec_command",
				input: { cmd: `sed -n 1,80p '${FOLDER}/wiki/refunds.md'` },
			}),
		).toEqual(["wiki/refunds.md"]);
	});

	test("an OpenCode and a pi session name it in the path of their own tools", () => {
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "read",
				input: { filePath: `${FOLDER}/adr/0003-prices.md` },
			}),
		).toEqual(["adr/0003-prices.md"]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "grep",
				input: { pattern: "price", path: `${FOLDER}/adr/` },
			}),
		).toEqual(["adr"]);
		expect(
			knowledgePathsNamed(FOLDER, { name: "ls", input: { path: FOLDER } }),
		).toEqual([""]);
	});

	test("a call that names no path of the folder gives nothing", () => {
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Read",
				input: { file_path: "/work/project/README.md" },
			}),
		).toEqual([]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Read",
				input: { file_path: `${FOLDER}-old/wiki/a.md` },
			}),
		).toEqual([]);
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Bash",
				input: { command: `cat "${FOLDER}/../p2/wiki/a.md"` },
			}),
		).toEqual([]);
		expect(knowledgePathsNamed(FOLDER, { name: "Bash", input: null })).toEqual(
			[],
		);
	});

	test("the knowledge tools, a tool that changes a file and a hand-over to another agent do not count", () => {
		const input = { path: `${FOLDER}/wiki/a.md`, file_path: `${FOLDER}/a.md` };
		for (const name of [
			"read_knowledge",
			"mcp__nightshift__search_knowledge",
			"Write",
			"Edit",
			"apply_patch",
			"Task",
			"Agent",
		]) {
			expect(knowledgePathsNamed(FOLDER, { name, input })).toEqual([]);
		}
	});

	test("one call counts a path once, and at most 5 paths", () => {
		expect(
			knowledgePathsNamed(FOLDER, {
				name: "Bash",
				input: {
					command: [1, 2, 3, 4, 5, 6, 1]
						.map((n) => `cat ${FOLDER}/wiki/${n}.md`)
						.join("; "),
				},
			}),
		).toEqual([
			"wiki/1.md",
			"wiki/2.md",
			"wiki/3.md",
			"wiki/4.md",
			"wiki/5.md",
		]);
	});
});

describe("the uses by file of a tool call", () => {
	test("each path is one read by file, found when it is a file of the knowledge, with no text of the call", () => {
		const files = new Set(["wiki/refunds.md"]);
		expect(
			usesByFile(FOLDER, files, {
				name: "Bash",
				input: {
					command: `grep -rl refund "${FOLDER}"; cat "${FOLDER}/INDEX.md" "${FOLDER}/wiki/refunds.md"`,
				},
			}),
		).toEqual([
			{ kind: "read", path: "", found: false, way: "file" },
			{ kind: "read", path: "INDEX.md", found: false, way: "file" },
			{ kind: "read", path: "wiki/refunds.md", found: true, way: "file" },
		]);
		expect(
			usesByFile(FOLDER, files, { name: "Read", input: { file_path: "/a" } }),
		).toEqual([]);
	});
});

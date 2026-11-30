import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { checkComments, lowered } from "./check-comments";
import { digest } from "./comments/digest";
import { banned } from "./comments/scan";
import { strip } from "./comments/strip";

const roots: string[] = [];
afterAll(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function tree(files: Record<string, string>): string {
	const root = mkdtempSync(join(tmpdir(), "comments-"));
	roots.push(root);
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, file)), { recursive: true });
		writeFileSync(join(root, file), text);
	}
	return root;
}

describe("a comment", () => {
	test("is found in each form, and not in a string or a template", () => {
		const source = [
			"/** Doc. */",
			"const a = 1; // trailing",
			"/* block */",
			'const b = "// not one";',
			"const c = `/* not one ${a} */`;",
			"const d = /\\/\\/x/;",
		].join("\n");
		expect(banned(source, "a.ts").map((comment) => comment.line)).toEqual([
			1, 2, 3,
		]);
	});

	test("that a tool reads stays", () => {
		const source = [
			'/// <reference types="vite/client" />',
			"// @ts-expect-error the library has no types",
			"// biome-ignore lint/suspicious/noExplicitAny: the wire sends any",
			"const a = /* @__PURE__ */ make();",
			"/** @filledBy engine/runs */",
			"type Port = {};",
		].join("\n");
		expect(banned(source, "a.ts")).toEqual([]);
	});

	test("around a `@filledBy` tag is one, until only the tag is left", () => {
		const source =
			"/** Opens the run. @filledBy engine/runs: it owns them */\n";
		expect(banned(source, "a.ts")).toHaveLength(1);
		expect(strip(source, "a.ts")).toBe("/** @filledBy engine/runs */\n");
	});
});

describe("strip", () => {
	test("removes whole lines, the end of a line and a JSX comment", () => {
		const source = [
			"/**",
			" * Doc.",
			" */",
			"export const a = 1; // trailing",
			"export const b = /* inline */ 2;",
			"export const view = (",
			"\t<div>",
			"\t\t{/* a note */}",
			"\t\t<span />",
			"\t</div>",
			");",
			"",
		].join("\n");
		expect(strip(source, "a.tsx")).toBe(
			[
				"export const a = 1;",
				"export const b = 2;",
				"export const view = (",
				"\t<div>",
				"\t\t<span />",
				"\t</div>",
				");",
				"",
			].join("\n"),
		);
	});

	test("keeps the comments that a tool reads", () => {
		const source = "// @ts-expect-error no types\nimport a from 'a';\n";
		expect(strip(source, "a.ts")).toBe(source);
	});
});

describe("the digest", () => {
	test("gives each comment with its line and the code after it", () => {
		const source = "/** Doc. */\nexport const a = 1;\n";
		expect(digest(source, "a.ts")).toBe(
			"## a.ts\n[L1] /** Doc. */\n> export const a = 1;\n",
		);
	});
});

describe("the check", () => {
	test("fails a comment in a file that is not listed", () => {
		const root = tree({ "src/a.ts": "// why\nexport const a = 1;\n" });
		expect(checkComments(root, "")).toEqual([
			"src/a.ts:1 has a comment. Say it with a name, a test or an ADR.",
		]);
	});

	test("lets a listed file keep its count, and fails one more", () => {
		const root = tree({ "src/a.ts": "// one\n// two\nexport const a = 1;\n" });
		expect(checkComments(root, "src/a.ts 2\n")).toEqual([]);
		const more = tree({
			"src/a.ts": "// one\n// two\nexport const a = 1; // three\n",
		});
		expect(checkComments(more, "src/a.ts 2\n")).toEqual([
			"src/a.ts has 3 comments and scripts/comment-debt.txt allows 2. Remove the new ones.",
		]);
	});

	test("fails a list that is behind: a lower count, a clean file, a file that is gone", () => {
		const root = tree({
			"src/a.ts": "// one\nexport const a = 1;\n",
			"src/b.ts": "export const b = 1;\n",
		});
		expect(checkComments(root, "src/a.ts 3\nsrc/b.ts 1\nsrc/c.ts 2\n")).toEqual(
			[
				"scripts/comment-debt.txt: src/a.ts has 1 comments, not 3. Lower the number.",
				"scripts/comment-debt.txt: src/b.ts has no comments. Remove it.",
				"scripts/comment-debt.txt: src/c.ts is not a file. Remove it.",
			],
		);
	});

	test("skips generated code", () => {
		const root = tree({
			"packages/ui/src/components/button.tsx": "// generated\n",
			"apps/web/src/routeTree.gen.ts": "// generated\n",
			"apps/web/src/env.ts": "// generated\n",
		});
		expect(checkComments(root, "")).toEqual([]);
	});
});

describe("--update", () => {
	test("lowers a count and removes a clean file, and never adds or raises", () => {
		const root = tree({
			"src/a.ts": "// one\nexport const a = 1;\n",
			"src/b.ts": "export const b = 1;\n",
			"src/c.ts": "// one\n// two\nexport const c = 1;\n",
			"src/d.ts": "// not listed\n",
		});
		const next = lowered(root, "# Head.\nsrc/a.ts 3\nsrc/b.ts 1\nsrc/c.ts 1\n");
		expect(next).toBe("# Head.\nsrc/a.ts 1\nsrc/c.ts 1\n");
	});
});

describe("this repository", () => {
	test("passes", async () => {
		const root = join(import.meta.dir, "..");
		const debt = await Bun.file(
			join(import.meta.dir, "comment-debt.txt"),
		).text();
		expect(checkComments(root, debt)).toEqual([]);
	});
});

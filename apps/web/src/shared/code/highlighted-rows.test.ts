import { describe, expect, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";

import {
	type HighlightedRows,
	highlightRows,
	highlightText,
	NOT_HIGHLIGHTED,
	type RowHighlighter,
} from "./highlighted-rows";
import { loadHighlighter } from "./highlighter";

type Highlighter = NonNullable<Awaited<ReturnType<typeof loadHighlighter>>>;

const LANGUAGES = [
	"ansi",
	"bash",
	"css",
	"diff",
	"html",
	"java",
	"javascript",
	"json",
	"jsonata",
	"jsx",
	"kotlin",
	"markdown",
	"python",
	"sql",
	"tsx",
	"typescript",
	"yaml",
];

const LINES = [
	"",
	"# Plan for {{ticket}}",
	"- Read **the rules** and `{{steps.list.output}}`",
	"```bash",
	"```",
	"```",
	"echo \"many: $(jq -r '.items[3].name' data.json)\"",
	'if [ "$COUNT" -gt 3 ]; then',
	"fi",
	"cat <<EOF",
	"EOF",
	"curl -s https://example.com | jq '.rows | length' >> out.txt",
	"/* a note",
	"*/",
	"// one line",
	"const total = items.map((item) => item.count * 2);",
	"const text = `a \u0024{total} b",
	"`;",
	"function run(a: number): string {",
	"}",
	'"""',
	"'''",
	"def run(a, b=2):",
	"    return a + b  # sum",
	'{ "name": "x", "list": [1, 2, {"deep": null}],',
	'"open": "text',
	'more" }',
	"$sum(orders.(price * quantity)) > 100 and status = 'open'",
	"key: >-",
	"  folded text",
	"list: [a, b]",
	"<!-- hidden",
	"-->",
	'<div class="a" data-x="1">text</div>',
	"<style>",
	"</style>",
	"<script>",
	"</script>",
	"a { color: red; }",
	".b > .c {",
	"SELECT name FROM runs WHERE status = 'done' -- all",
	"+added line",
	"-removed line",
	"@@ -1,2 +1,2 @@",
	'val name = "night \u0024{shift}"',
	"return <Card title={name}>{rows}</Card>;",
	"\u001b[31mred\u001b[0m plain \u001b[1;32mbold",
	"tail\r",
	"EOF\r",
	"\r",
	"a\rb",
];

const PIECES = [
	"x",
	" ",
	'"',
	"'",
	"`",
	"/*",
	"*/",
	"```",
	"<<EOF",
	"$(",
	")",
	"{",
	"}",
	"<!--",
	"-->",
	"#",
	"\\",
	"\n",
	"\r\n",
	"\r",
	"\r\r\n",
	"\r\n\r\n",
	"\n\r",
	"\n\n",
];

function random(seed: number) {
	let at = seed;

	return () => {
		at = (at + 0x6d2b79f5) | 0;
		let mixed = Math.imul(at ^ (at >>> 15), 1 | at);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

function shown(lines: readonly ReactNode[]) {
	return lines.map((line) =>
		(line as ReactElement<{ children: string; style: unknown }>[]).map(
			(token) => [token.props.children, token.props.style],
		),
	);
}

function chunkOf(code: string) {
	const end = code.lastIndexOf("\n") + 1;
	return {
		chunk: end > 0 ? code.slice(0, end - 1) : null,
		tail: code.slice(end),
	};
}

function whole(highlighter: Highlighter, code: string) {
	const { chunk, tail } = chunkOf(code);
	const done =
		chunk === null
			? { lines: [], state: undefined }
			: highlighter.highlight(chunk);

	return [...done.lines, highlighter.highlight(tail, done.state).lines[0]];
}

function step(highlighter: Highlighter, kept: HighlightedRows, code: string) {
	const { chunk, tail } = chunkOf(code);
	const rows = highlightRows(
		kept,
		chunk === null ? [] : highlighter.split(chunk),
		highlighter,
	);

	return {
		rows,
		lines: [
			...rows.map((row) => row.line),
			highlighter.highlight(tail, rows.at(-1)?.after?.state).lines[0],
		],
	};
}

function edit(code: string, next: () => number) {
	const pick = <T>(list: readonly T[]) =>
		list[Math.floor(next() * list.length)] as T;
	const at = Math.floor(next() * (code.length + 1));
	const kind = next();

	if (kind < 0.3) {
		return code.slice(0, at) + pick(PIECES) + code.slice(at);
	}

	if (kind < 0.45) {
		return code.slice(0, at) + code.slice(at + 1 + Math.floor(next() * 3));
	}

	if (kind < 0.6) {
		const lines = code.split("\n");
		lines.splice(Math.floor(next() * (lines.length + 1)), 0, pick(LINES));
		return lines.join("\n");
	}

	if (kind < 0.72) {
		const lines = code.split("\n");
		lines.splice(Math.floor(next() * lines.length), 1 + Math.floor(next() * 4));
		return lines.join("\n");
	}

	if (kind < 0.84) {
		const pasted = Array.from({ length: 2 + Math.floor(next() * 6) }, () =>
			pick(LINES),
		).join("\n");
		return code.slice(0, at) + pasted + code.slice(at);
	}

	if (kind < 0.92) {
		const to = Math.min(code.length, at + Math.floor(next() * 120));
		return code.slice(0, at) + pick(LINES) + code.slice(to);
	}

	return next() < 0.5 ? `${code}${pick(PIECES)}` : `${pick(PIECES)}${code}`;
}

async function highlighterOf(language: string) {
	const highlighter = await loadHighlighter(language);

	if (!highlighter) {
		throw new Error(`no highlighter for ${language}`);
	}

	return highlighter;
}

describe("highlightRows", () => {
	for (const [index, language] of LANGUAGES.entries()) {
		test(`${language}: each edit gives the lines of a fresh highlight`, async () => {
			const highlighter = await highlighterOf(language);
			const next = random(index + 1);
			let code = Array.from(
				{ length: 30 },
				() => LINES[Math.floor(next() * LINES.length)],
			).join("\n");
			let kept = step(highlighter, [], code).rows;

			for (let count = 0; count < 160; count++) {
				code = edit(code, next);

				const stepped = step(highlighter, kept, code);

				expect(shown(stepped.lines)).toEqual(shown(whole(highlighter, code)));
				kept = stepped.rows;
			}
		}, 60_000);
	}

	test("a block that opens above changes the lines below, and closes again", async () => {
		const highlighter = await highlighterOf("typescript");
		const code = "const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\n";
		let kept = step(highlighter, [], code).rows;

		for (const changed of [
			`/*\n${code}`,
			`/*\n${code.replace("b = 2;", "b = 2; */")}`,
			code.replace("a = 1;", "a = `"),
			code.replace("a = 1;", "a = `").replace("c = 3;", "c = `3`;`"),
			code,
		]) {
			const stepped = step(highlighter, kept, changed);

			expect(shown(stepped.lines)).toEqual(shown(whole(highlighter, changed)));
			kept = stepped.rows;
		}
	});

	test("a line that ends in a lone carriage return keeps it in each path", async () => {
		const highlighter = await highlighterOf("bash");
		const code = "cat <<EOF\nbody\nEOF\r\r\necho done\necho more\n";
		const first = step(highlighter, [], code);

		expect(shown(first.lines)).toEqual(shown(whole(highlighter, code)));

		const changed = code.replace("body", "body x");
		const second = step(highlighter, first.rows, changed);

		expect(shown(second.lines)).toEqual(shown(whole(highlighter, changed)));
	});

	test("kept states go when the languages of the highlighter change", () => {
		let epoch = 1;
		const made: { epoch: number }[] = [];
		const highlighter: RowHighlighter = {
			epoch: () => epoch,
			split: (code) => code.split("\n"),
			join: (rows) => rows.join("\n"),
			highlight(code, state) {
				const from = state as unknown as { epoch: number } | undefined;

				if (from && from.epoch !== epoch) {
					throw new Error("Not supported!");
				}

				const next = { epoch };

				made.push(next);
				return {
					lines: code.split("\n"),
					state: next as unknown as ReturnType<
						RowHighlighter["highlight"]
					>["state"],
				};
			},
		};
		const first = highlightText(NOT_HIGHLIGHTED, highlighter, "a\nb\nc");
		const second = highlightText(first, highlighter, "a\nb\nc\nd");

		expect(second.rows.map((row) => row.line)).toEqual(["a", "b", "c", "d"]);

		epoch = 2;

		const third = highlightText(second, highlighter, "a\nb\nc\nd\ne");

		expect(third.rows.map((row) => row.line)).toEqual([
			"a",
			"b",
			"c",
			"d",
			"e",
		]);
		expect(third.rows.at(-1)?.after?.state).toBe(made.at(-1) as never);
		expect(highlightText(third, highlighter, "a\nb\nc\nd\ne")).toBe(third);
	});

	test("a change in one line keeps the other lines as they are", async () => {
		const highlighter = await highlighterOf("bash");
		const lines = Array.from({ length: 40 }, (_, at) => `echo "line ${at}"`);
		const first = step(highlighter, [], `${lines.join("\n")}\n`).rows;
		const second = step(highlighter, first, `x${lines.join("\n")}\n`).rows;
		const third = step(highlighter, second, `xy${lines.join("\n")}\n`).rows;

		expect(third[0]?.line).not.toBe(second[0]?.line);

		for (let at = 1; at < lines.length; at++) {
			expect(third[at]).toBe(second[at] as (typeof third)[number]);
		}
	});
});

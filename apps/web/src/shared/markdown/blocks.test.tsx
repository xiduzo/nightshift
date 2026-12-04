import { describe, expect, test } from "bun:test";
import { Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownBlocks } from "./blocks";

const SAMPLES = [
	"# Plan\n\nThe step reads the file.\n\nIt checks each item.\n\n## Next\n\nIt writes a note.",
	"Steps:\n\n- read the file\n- check it\n\nThen:\n\n1. write\n2. send\n\nDone.",
	"A loose list:\n\n- one\n\n- two\n\n  more about two\n\n- three\n\nAfter the list.",
	"Code:\n\n```ts\nconst a = 1;\n\nconst b = 2;\n```\n\nText after.\n\n~~~\nx\n\n```\ny\n~~~\n\nEnd.",
	"Not a fence: ```js```\n\nnext\n\n````md\n```\ninner\n\n```\n````\n\nlast",
	"Para\n\n    indented code\n\n    more code\n\nback",
	"| a | b |\n| - | - |\n| 1 | 2 |\n\n> quote one\n\n> quote two\n\n---\n\n* * *\n\nend",
	"See [the docs][docs].\n\nMore text.\n\n[docs]: https://example.com",
	"A note[^1].\n\nMore.\n\n[^1]: The note.",
	"<!-- hidden\n\nstill hidden -->\n\nshown",
	"Mixed\n- a\n- b\n\n3) three\n\n+ plus\n\n- [ ] task\n- [x] done\n\n**bold**\n\n_it_",
	"Heading\n=======\n\nSub\n---\n\nText\n\n\n\nafter blank lines\r\n\r\nwindows lines",
	"\n\nStarts late\n\n<div>block</div>\n\nnext <b>inline</b>\n\n<div>\nopen\n\nafter",
	"> quote\n> ```\n> code\n\n> more\n\n- item\n\n  ```\n  code\n\n  code\n  ```\n\ndone",
];

function html(blocks: string[]): string {
	return renderToStaticMarkup(
		<>
			{blocks.map((block, at) => (
				<Fragment key={at}>
					{at > 0 ? "\n" : null}
					<ReactMarkdown remarkPlugins={[remarkGfm]}>{block}</ReactMarkdown>
				</Fragment>
			))}
		</>,
	);
}

describe("markdownBlocks", () => {
	test("the blocks show the same as the whole text, at every point of the stream", () => {
		for (const sample of SAMPLES) {
			for (let end = 1; end <= sample.length; end++) {
				const text = sample.slice(0, end);
				expect(html(markdownBlocks(text, 0))).toBe(html([text]));
			}
		}
	});

	test("a finished block stays the same while the text grows", () => {
		const first = markdownBlocks("# Plan\n\nThe step reads", 0);
		const later = markdownBlocks(
			"# Plan\n\nThe step reads the file.\n\nNext",
			0,
		);
		expect(later[0]).toBe(first[0] as string);
		expect(later).toHaveLength(3);
	});

	test("joins short blocks until they hold enough text", () => {
		const paragraph = `${"word ".repeat(120)}\n\n`;
		const blocks = markdownBlocks(paragraph.repeat(5));
		expect(blocks).toHaveLength(3);
		expect(blocks.join("")).toBe(paragraph.repeat(5));
	});
});

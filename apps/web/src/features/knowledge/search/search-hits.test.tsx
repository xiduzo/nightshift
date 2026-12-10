import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { KnowledgeHit } from "@/shared/api";
import { SearchHits } from "./search-hits";

afterEach(cleanup);

const spot = { section: null, line: 1, page: null, snippet: [], text: "" };

const hits: KnowledgeHit[] = [
	{
		...spot,
		path: "ops/deploy-v2.md",
		title: "Deploy",
		section: "Roll out",
		line: 14,
		text: "Roll out on Tuesday.\nTell the team one day before.",
		snippet: [{ text: "Roll out on Tuesday.", match: false }],
		score: 1,
		found: ["words"],
		match: "all",
		words: ["roll", "out"],
		age: { day: "2026-11-02", of: "updated" },
		also: [
			{ ...spot, section: "Roll back", line: 40 },
			{ ...spot, copy: { path: "ops/deploy-v1.md", why: "older" } },
			{ ...spot, copy: { path: "ops/deploy-short.md", why: "shorter" } },
		],
	},
	{
		...spot,
		path: "web/hosting-faq.md",
		title: "Hosting FAQ",
		snippet: [
			{ text: "How to ", match: false },
			{ text: "roll", match: true },
			{ text: " a release", match: false },
		],
		score: 0.5,
		found: ["words"],
		match: "some",
		words: ["roll"],
		age: { day: "2026-01-16", of: "read" },
		source: "https://example.com/faq",
		also: [],
	},
	{
		...spot,
		path: "notes/release.pdf",
		title: "Release notes",
		page: 3,
		text: "We ship each week.",
		score: 0.2,
		found: ["meaning"],
		match: "meaning",
		words: [],
		also: [{ ...spot, copy: { path: "notes/mirror.pdf", why: "same" } }],
	},
];

const rows = () => [...document.querySelectorAll('[data-slot="item"]')];
const said = (row: Element | undefined) => row?.textContent ?? "";

test("a hit shows the text of its section, how strong it is, its day and what is under it", () => {
	render(<SearchHits hits={hits} onOpen={() => {}} />);
	const [first, second, third] = rows();
	expect(rows()).toHaveLength(3);
	expect(said(first)).toContain("All words");
	expect(said(first)).toContain("ops/deploy-v2.md · Roll out · line 14");
	expect(said(first)).toContain("Updated 2026-11-02");
	expect(said(first)).toContain(
		"Roll out on Tuesday.\nTell the team one day before.",
	);
	expect(said(first)).toContain("Also in this file: Roll back · line 40");
	expect(said(first)).toContain("Older version: ops/deploy-v1.md");
	expect(said(first)).toContain("Shorter copy: ops/deploy-short.md");
	expect(said(first)).not.toContain("Found:");

	expect(said(second)).toContain("Some words");
	expect(said(second)).toContain(
		"Read from the web on 2026-01-16 · https://example.com/faq · Found: roll",
	);
	expect(said(second)).toContain("How to roll a release");
	expect(second?.querySelector("mark")?.textContent).toBe("roll");

	expect(said(third)).toContain("By meaning only");
	expect(said(third)).toContain("notes/release.pdf · page 3");
	expect(said(third)).toContain("We ship each week.");
	expect(said(third)).toContain("Nearly the same text: notes/mirror.pdf");
});

test("Open file opens the file of the hit, not a copy under it", () => {
	const opened: string[] = [];
	const view = render(
		<SearchHits hits={hits} onOpen={(path) => opened.push(path)} />,
	);
	const [button] = view.getAllByRole("button", { name: "Open file" });
	if (button) fireEvent.click(button);
	expect(opened).toEqual(["ops/deploy-v2.md"]);
});

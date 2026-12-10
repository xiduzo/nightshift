import { describe, expect, test } from "bun:test";
import {
	ageText,
	copyText,
	foldedOf,
	matchText,
	placeText,
	wordsText,
} from "./hit-words";

const spot = {
	section: "Deploy",
	line: 12,
	page: null,
	snippet: [],
	text: "",
};

describe("hit words", () => {
	test("says how strong a hit is, and which words a weaker hit holds", () => {
		expect(matchText({ match: "all" })).toBe("All words");
		expect(matchText({ match: "some" })).toBe("Some words");
		expect(matchText({ match: "meaning" })).toBe("By meaning only");
		expect(wordsText({ match: "some", words: ["deploy", "server"] })).toBe(
			"Found: deploy, server",
		);
		expect(wordsText({ match: "all", words: ["deploy"] })).toBeNull();
		expect(wordsText({ match: "meaning", words: [] })).toBeNull();
	});

	test("says how old the text is, in the words of its day", () => {
		expect(ageText({ age: { day: "2026-11-02", of: "updated" } })).toBe(
			"Updated 2026-11-02",
		);
		expect(ageText({ age: { day: "2026-03-01", of: "published" } })).toBe(
			"Published 2026-03-01",
		);
		expect(ageText({ age: { day: "2026-01-16", of: "read" } })).toBe(
			"Read from the web on 2026-01-16",
		);
		expect(ageText({ age: { day: "2026-03-01", of: "changed" } })).toBe(
			"Last changed here on 2026-03-01",
		);
		expect(ageText({ age: { day: "2026-05", of: "named" } })).toBe(
			"Dated 2026-05",
		);
		expect(ageText({ age: { day: "2025", of: "named" } })).toBe("Dated 2025");
		expect(ageText({})).toBeNull();
	});

	test("names the place of a section: its heading, and its line or page", () => {
		expect(placeText(spot)).toBe("Deploy · line 12");
		expect(placeText({ section: null, line: 1, page: 4 })).toBe("page 4");
	});

	test("splits what is under a hit: copies of the file, and its other sections", () => {
		const older = { path: "plan-v1.md", why: "older" as const };
		const shorter = { path: "summary.md", why: "shorter" as const };
		const same = { path: "mirror.md", why: "same" as const };
		const folded = foldedOf({
			also: [
				{ ...spot, copy: older },
				{ ...spot, line: 40, section: "Roll back" },
				{ ...spot, copy: shorter },
			],
		});
		expect(folded.copies).toEqual([older, shorter]);
		expect(folded.sections.map((each) => each.line)).toEqual([40]);
		expect([older, shorter, same].map(copyText)).toEqual([
			"Older version",
			"Shorter copy",
			"Nearly the same text",
		]);
	});
});

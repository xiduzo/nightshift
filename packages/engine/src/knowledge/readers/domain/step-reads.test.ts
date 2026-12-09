import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import { isPageAddress, mapLimit, NOT_A_PAGE, pageFile } from "./step-reads";

const READ_AT = parseInstant("2026-11-20T23:30:00Z");

describe("what a step gets of its page reader", () => {
	const read = {
		status: "read" as const,
		title: ' Refund\n "policy" ',
		markdown: "\nGift cards are final.\n\n",
		links: [],
		mark: { fingerprint: "f" },
		contentType: "text/html",
	};

	test("a page's file: its title, its address and the day it was read above its Markdown", () => {
		expect(pageFile("https://example.com/a", read, READ_AT)).toBe(
			'---\ntitle: "Refund \\"policy\\""\nsource: https://example.com/a\nread: 2026-11-20\n---\n\nGift cards are final.\n',
		);
	});

	test("a page's file names the days that the page gives for itself", () => {
		const file = pageFile(
			"https://example.com/a",
			{
				...read,
				published: parseInstant("2026-03-04T08:00:00+02:00"),
				updated: parseInstant("2026-11-02T10:00:00Z"),
			},
			READ_AT,
		);
		expect(file.split("\n").slice(0, 7)).toEqual([
			"---",
			'title: "Refund \\"policy\\""',
			"source: https://example.com/a",
			"read: 2026-11-20",
			"published: 2026-03-04",
			"updated: 2026-11-02",
			"---",
		]);
	});

	test("a step must give a web address", () => {
		expect(NOT_A_PAGE).toBe("Give the page as url=https://…");
		expect(isPageAddress("HTTPS://example.com")).toBe(true);
		expect(isPageAddress("example.com")).toBe(false);
	});

	test("a map gives 100 addresses unless the step asks 1 to 5,000", () => {
		expect(mapLimit(null)).toBe(100);
		expect(mapLimit("not a number")).toBe(100);
		expect(mapLimit("0")).toBe(100);
		expect(mapLimit("-3")).toBe(1);
		expect(mapLimit("20")).toBe(20);
		expect(mapLimit("999999")).toBe(5_000);
	});
});

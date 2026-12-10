import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import { fileAge } from "./age";

const page = (lines: string[]) => `---\n${lines.join("\n")}\n---\n\n# Page\n`;

describe("fileAge", () => {
	test("a stored page gives the day its text changed, and its address", () => {
		expect(
			fileAge(
				"web/refunds.md",
				page([
					'title: "Refund policy"',
					"source: https://example.com/docs/refunds",
					"read: 2026-11-20",
					"published: 2026-03-04",
					"updated: 2026-11-02",
				]),
			),
		).toEqual({
			day: "2026-11-02",
			of: "updated",
			source: "https://example.com/docs/refunds",
		});
	});

	test("without a day of the text, a page gives the day it was read", () => {
		expect(
			fileAge(
				"web/refunds.md",
				page(["source: https://example.com/r", "read: 2026-11-20"]),
			),
		).toEqual({
			day: "2026-11-20",
			of: "read",
			source: "https://example.com/r",
		});
	});

	test("a day in the path counts: a full day, a month or a year", () => {
		expect(fileAge("meetings/2026-01-12-weekly.md", "# Weekly").day).toBe(
			"2026-01-12",
		);
		expect(fileAge("ops/retention-2025-02.md", "").day).toBe("2025-02");
		expect(fileAge("inventory/equipment-2025.md", "")).toEqual({
			day: "2025",
			of: "named",
			source: null,
		});
		expect(fileAge("notes/20260309 call.md", "").day).toBe("2026-03-09");
	});

	test("a number that is no year gives no day", () => {
		expect(fileAge("adr/0012-flows.md", "").day).toBeNull();
		expect(fileAge("ops/v2026x.md", "").day).toBeNull();
	});

	test("with nothing else, the day the file last changed", () => {
		expect(
			fileAge("wiki/Home.md", "# Home", parseInstant("2026-03-01T12:00:00Z")),
		).toEqual({
			day: "2026-03-01",
			of: "changed",
			source: null,
		});
		expect(fileAge("wiki/Home.md", "# Home")).toEqual({
			day: null,
			of: null,
			source: null,
		});
	});
});

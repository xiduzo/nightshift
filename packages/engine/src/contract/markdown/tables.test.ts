import { describe, expect, test } from "bun:test";
import { tableHeadAbove } from "./tables";

const TABLE = [
	"Text.",
	"| Thing | Count |",
	"| --- | ---: |",
	"| Paddles | 8 |",
	"| Dry bags | 9 |",
	"",
	"| not | a table |",
	"| only | rows |",
];

describe("tableHeadAbove", () => {
	test("a row below the header gives the line of the header", () => {
		expect(tableHeadAbove(TABLE, 3)).toBe(1);
		expect(tableHeadAbove(TABLE, 4)).toBe(1);
	});

	test("the header, its rule and a line outside a table give nothing", () => {
		expect(tableHeadAbove(TABLE, 0)).toBeNull();
		expect(tableHeadAbove(TABLE, 1)).toBeNull();
		expect(tableHeadAbove(TABLE, 2)).toBeNull();
	});

	test("rows with no rule under the first one are not a table", () => {
		expect(tableHeadAbove(TABLE, 7)).toBeNull();
	});
});

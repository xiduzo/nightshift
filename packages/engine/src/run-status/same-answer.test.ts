import { describe, expect, test } from "bun:test";
import { sameAnswer } from "./same-answer";

const answers = (counts: Record<string, number>) =>
	new Map(Object.entries(counts));

describe("the same answer of a person at a Gate", () => {
	test("is a pattern from 4 answers, when 4 of 5 or more are the same", () => {
		expect(sameAnswer(answers({ yes: 4 }))).toEqual({
			choice: "yes",
			times: 4,
			of: 4,
		});
		expect(sameAnswer(answers({ yes: 4, no: 1 }))).toEqual({
			choice: "yes",
			times: 4,
			of: 5,
		});
	});

	test("is none with fewer answers, or with fewer the same", () => {
		expect(sameAnswer(answers({}))).toBeNull();
		expect(sameAnswer(answers({ yes: 3 }))).toBeNull();
		expect(sameAnswer(answers({ yes: 3, no: 1 }))).toBeNull();
		expect(sameAnswer(answers({ yes: 7, no: 2 }))).toBeNull();
	});
});

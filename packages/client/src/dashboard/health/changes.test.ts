import { describe, expect, test } from "bun:test";
import {
	changeSummary,
	measuresBy,
	moveKindOf,
	moveStep,
	moveText,
	moveTone,
	verdictLabel,
} from "./changes";

const format = {
	cost: (usd: number) => `$${usd.toFixed(2)}`,
	time: (ms: number) => `${Math.round(ms / 60_000)} min`,
};

const change = {
	firstAt: 0,
	at: 0,
	saves: 2,
	added: 1,
	removed: 0,
	changed: 5,
	edges: 1,
	settings: 0,
};

describe("before and after in words", () => {
	test("a change says what it changed", () => {
		expect(changeSummary(change)).toBe(
			"Added 1 step, changed 5 steps, changed 1 edge",
		);
		expect(changeSummary({ ...change, added: 0, changed: 0, edges: 0 })).toBe(
			"Changed the flow",
		);
	});

	test("a verdict with too few runs says so", () => {
		expect(verdictLabel("few")).toBe("Too few runs to tell");
	});

	test("a move says what to do and why", () => {
		const move = {
			kind: "sameAnswer" as const,
			nodeId: "review",
			choice: "ready",
			times: 5,
			of: 6,
			deadline: false,
			runId: "r",
		};
		expect(moveText(move, format)).toEqual({
			title: "Let review go on with “ready” unless you object",
			why: "You chose “ready” 5 of 6 times.",
		});
		expect(moveTone(move)).toBe("up");
		expect(moveStep(move)).toBe("review");
	});

	test("a move with money and time formats them", () => {
		expect(
			moveText(
				{
					kind: "loop",
					nodeId: "slide",
					from: "capture",
					outcome: "broken",
					times: 3,
					rounds: 2,
					extraUsd: 4.5,
					runId: "r",
				},
				format,
			).why,
		).toBe(
			"capture sent the run back to slide on “broken” 3 times. The extra rounds cost $4.50.",
		);
	});

	test("a step that gets the same question again says what to put into it", () => {
		const move = {
			kind: "sameQuestion" as const,
			nodeId: "triage",
			same: 12,
			asked: 26,
			usd: 2.4,
			runId: "r",
		};
		expect(moveText(move, format)).toEqual({
			title:
				"Put what changes into the prompt of triage, and let a rule skip what did not change",
			why: "triage got a question it had before 12 of 26 times, and ended on the same outcome. That work cost $2.40.",
		});
		expect(moveText({ ...move, usd: 0 }, format).why).toBe(
			"triage got a question it had before 12 of 26 times, and ended on the same outcome.",
		);
		expect(moveTone(move)).toBe("hold");
		expect(moveStep(move)).toBe("triage");
	});

	test("a Gate that nobody answers says what to try", () => {
		const move = {
			kind: "noAnswer" as const,
			nodeId: "review",
			byDeadline: 5,
			left: 0,
			asked: 6,
			deadline: true,
			runId: "r",
		};
		expect(moveText(move, format)).toEqual({
			title: "Let a rule or a model choose at review, or remove it",
			why: "Nobody answered review 5 of 6 times, and its deadline chose for you. To keep it, answer from your phone, or set a longer or a shorter deadline.",
		});
		expect(
			moveText({ ...move, byDeadline: 0, left: 3, deadline: false }, format),
		).toEqual({
			title: "Give review a deadline, or let a rule or a model choose",
			why: "Nobody answered review 3 of 6 times, and the run ended while it waited. To keep it as it is, answer from your phone.",
		});
		expect(moveText({ ...move, byDeadline: 3, left: 1 }, format).why).toBe(
			"Nobody answered review 4 of 6 times. Its deadline chose 3 times, and 1 run ended while it waited. To keep it, answer from your phone, or set a longer or a shorter deadline.",
		);
		expect(moveTone(move)).toBe("hold");
	});

	test("no sentence of a move is longer than 20 words", () => {
		const texts = [
			moveText(
				{
					kind: "sameQuestion",
					nodeId: "triage",
					same: 12,
					asked: 26,
					usd: 2.4,
					runId: "r",
				},
				format,
			),
			moveText(
				{
					kind: "noAnswer",
					nodeId: "review",
					byDeadline: 3,
					left: 1,
					asked: 6,
					deadline: true,
					runId: "r",
				},
				format,
			),
		];
		const sentences = texts
			.flatMap(({ title, why }) => [title, ...why.split(/(?<=\.) /)])
			.map((sentence) => sentence.split(" ").length);
		expect(Math.max(...sentences)).toBeLessThanOrEqual(20);
	});

	test("a move is known by its kind", () => {
		expect(moveKindOf("edge")).toBe("edge");
		expect(moveKindOf("nope")).toBeUndefined();
	});
});

test("measuresBy groups the measures by how they moved", () => {
	expect(
		measuresBy({
			trends: {
				finished: "same",
				unplanned: "same",
				waitMs: "better",
				workMs: "worse",
				costUsd: "better",
				cleaner: "same",
				energyWh: "same",
			},
		}),
	).toEqual({
		better: ["waitMs", "costUsd"],
		same: ["finished", "unplanned", "cleaner", "energyWh"],
		worse: ["workMs"],
	});
});

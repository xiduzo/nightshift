import { describe, expect, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import { reviewPorts } from "../test-support";
import { listAskedQuestions } from "./list-asked-questions";
import { listQuestions } from "./list-questions";
import { readQuestionSet } from "./read-question-set";

describe("listQuestions", () => {
	test("each question asked with the files a person marked, or null outside the set, and the set", async () => {
		const ports = await reviewPorts();
		for (const [query, at] of [
			["rollback", 1],
			["Deploy at night", 2],
		] as const) {
			await ports.logUse("p1", {
				type: "KnowledgeSearched",
				at,
				runId: null,
				stepId: null,
				payload: { query, hits: [] },
			});
		}
		const set = [
			{ query: "deploy  at night", answers: ["a.md"], markedAt: 1, by: null },
		];
		const listed = await listQuestions({
			access: ports.access,
			asked: listAskedQuestions(ports),
			questionSet: async () => set,
		})(NIGHT_SHIFT, { spaceId: "space-1", projectId: "p1", limit: 5 });
		expect(listed.set).toEqual(set);
		expect(listed.asked.map(({ query, answers }) => [query, answers])).toEqual([
			["Deploy at night", ["a.md"]],
			["rollback", null],
		]);
	});

	test("only a Member of the Space lists the questions", async () => {
		const ports = await reviewPorts();
		const list = listQuestions({
			access: ports.access,
			asked: listAskedQuestions(ports),
			questionSet: readQuestionSet(ports),
		});
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				list(actor, { spaceId: "space-1", projectId: "p1" }),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});

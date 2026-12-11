import { describe, expect, test } from "bun:test";
import { dataProblem, schemaProblem } from "./json-schema";

const formOf = (name: string, more: Record<string, unknown> = {}) => ({
	...more,
	type: "object",
	required: ["choice"],
	properties: {
		choice: { type: "string", enum: [`${name}-a`, `${name}-b`] },
		amount: { type: "number", minimum: 0 },
	},
});

function useManyOthers(round: string) {
	for (let i = 0; i < 450; i++) {
		const name = `${round}-${i}`;
		expect(dataProblem(formOf(name), { choice: `${name}-a` })).toBeNull();
	}
}

describe("a compiled output schema is kept only while it is among the newest", () => {
	test("a schema that many newer schemas pushed out gives the same answers when it comes back", () => {
		const good = { choice: "first-b", amount: 2 };
		const bad = { choice: "other", amount: -1 };
		const before = {
			good: dataProblem(formOf("first"), good),
			bad: dataProblem(formOf("first"), bad),
		};
		expect(before.good).toBeNull();
		expect(before.bad).toContain("data/choice must be equal to one of");
		expect(before.bad).toContain("data/amount must be >= 0");

		useManyOthers("pushed-out");

		expect({
			good: dataProblem(formOf("first"), good),
			bad: dataProblem(formOf("first"), bad),
		}).toEqual(before);
		expect(schemaProblem(formOf("first"))).toBeNull();
	});

	test("a schema with an id comes back after it left: the validator let its id go", () => {
		const named = () => formOf("named", { $id: "https://example.test/form" });
		expect(dataProblem(named(), { choice: "named-a" })).toBeNull();

		useManyOthers("id");

		expect(schemaProblem(named())).toBeNull();
		expect(dataProblem(named(), { choice: "named-a" })).toBeNull();
		expect(dataProblem(named(), { choice: "nope" })).toContain(
			"data/choice must be equal to one of",
		);
	});

	test("a schema in use stays ready while newer schemas come and go", () => {
		const data = { choice: "steady-a" };
		for (let i = 0; i < 450; i++) {
			expect(dataProblem(formOf("steady"), data)).toBeNull();
			expect(dataProblem(formOf(`passing-${i}`), data)).toContain(
				"data/choice must be equal to one of",
			);
		}
	});
});

describe("a schema that is not valid JSON Schema", () => {
	test("gets the same problem each time it is checked, with an id too", () => {
		const broken = () => ({
			$id: "https://example.test/broken",
			type: "object",
			properties: { choice: { type: "strng" } },
		});
		const first = schemaProblem(broken());
		expect(first).toStartWith(
			"The output schema of this node is not a valid JSON Schema: ",
		);
		expect(first).toContain("data/properties/choice/type");
		expect(schemaProblem(broken())).toBe(first);
		expect(dataProblem(broken(), {})).toContain("data/properties/choice/type");
	});
});

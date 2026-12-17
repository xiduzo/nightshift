import { expect, test } from "bun:test";
import type { RunDetail } from "@/shared/api";
import { keptNow } from "./kept-topic";

const change = (name: string, value: string | number, at: number) => ({
	scope: null,
	name,
	value,
	stepId: "s",
	at,
});

test("a kept variable shows its newest value, and other variables stay out", () => {
	const run = {
		flow: {
			variables: [
				{ name: "last_sync", type: "text", keep: "project" },
				{ name: "round", type: "number" },
			],
		},
		variables: [
			change("last_sync", "2026-11-24", 1),
			change("round", 2, 2),
			change("last_sync", "2026-11-25", 3),
		],
	} as unknown as Pick<RunDetail, "flow" | "variables">;
	expect(keptNow(run)).toEqual([
		{
			name: "last_sync",
			value: "2026-11-25",
			change: change("last_sync", "2026-11-25", 3),
		},
	]);
});

test("a kept variable that no step set yet has no value", () => {
	const run = {
		flow: { variables: [{ name: "cursor", type: "text", keep: "project" }] },
		variables: [],
	} as unknown as Pick<RunDetail, "flow" | "variables">;
	expect(keptNow(run)).toEqual([{ name: "cursor", value: null, change: null }]);
});

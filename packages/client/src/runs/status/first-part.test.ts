import { describe, expect, test } from "bun:test";
import type { RunStatus } from "../types";
import { firstPart } from "./first-part";

const STATUSES: RunStatus[] = [
	"running",
	"waiting",
	"sleeping",
	"finished",
	"failed",
	"stopped",
	"interrupted",
];

describe("a run's first part: its checks and its own copy of the project", () => {
	test("works while the run has no copy and no step yet, and fails when the run fails there", () => {
		expect(
			Object.fromEntries(
				STATUSES.map((status) => [
					status,
					firstPart({ worktreePath: "" }, status, []),
				]),
			),
		).toEqual({
			running: "working",
			waiting: null,
			sleeping: null,
			finished: null,
			failed: "failed",
			stopped: null,
			interrupted: null,
		});
	});

	test("is done once the run has its copy, or a step", () => {
		for (const status of STATUSES) {
			expect(firstPart({ worktreePath: "/w/run-1" }, status, [])).toBeNull();
			expect(firstPart({ worktreePath: "" }, status, [{}])).toBeNull();
		}
	});
});

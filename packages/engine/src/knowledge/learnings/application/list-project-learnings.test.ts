import { describe, expect, test } from "bun:test";
import {
	allowing,
	inMemoryAccess,
} from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import type { WaitingLearning } from "../domain/waiting";
import { listProjectLearnings } from "./list-project-learnings";
import type { ListWaitingLearnings } from "./list-waiting-learnings";

const learning = (id: string, proposedAt: number): WaitingLearning => ({
	id,
	runId: "run-1",
	stepId: null,
	notes: ["A note."],
	scopes: [{ kind: "project" }],
	changes: [null],
	proposedAt,
});

describe("listProjectLearnings", () => {
	test("the learnings of every project, each with its project, newest first and by id for a tie", async () => {
		const asked: ListWaitingLearnings[] = [];
		const waitingIn = new Map([
			["p1", [learning("b", 2), learning("old", 1)]],
			["p2", [learning("a", 2), learning("new", 3)]],
		]);
		const list = listProjectLearnings({
			access: inMemoryAccess(),
			waiting: async (_actor, request) => {
				asked.push(request);
				return waitingIn.get(request.projectId) ?? [];
			},
		});
		const listed = await list(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectIds: ["p1", "p2", "p3"],
		});
		expect(listed.map(({ id, projectId }) => [id, projectId])).toEqual([
			["new", "p2"],
			["a", "p2"],
			["b", "p1"],
			["old", "p1"],
		]);
		expect(asked).toEqual([
			{ spaceId: "space-1", projectId: "p1" },
			{ spaceId: "space-1", projectId: "p2" },
			{ spaceId: "space-1", projectId: "p3" },
		]);
	});

	test("no project, no learnings", async () => {
		const list = listProjectLearnings({
			access: inMemoryAccess(),
			waiting: async () => [],
		});
		expect(
			await list(NIGHT_SHIFT, { spaceId: "space-1", projectIds: [] }),
		).toEqual([]);
	});

	test("only a Member of the Space lists what waits", async () => {
		const ports = { access: inMemoryAccess(), waiting: async () => [] };
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				listProjectLearnings(ports)(actor, {
					spaceId: "space-1",
					projectIds: ["p1"],
				}),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});

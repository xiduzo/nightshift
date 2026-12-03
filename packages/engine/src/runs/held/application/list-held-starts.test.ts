import { expect, test } from "bun:test";
import { heldGround, T0 } from "../test-support";
import { listHeldStarts } from "./list-held-starts";

test("the list shows the open starts of a Space, soonest first", async () => {
	const ground = await heldGround();
	const ada = ground.access.as("member", ground.spaceId);
	await ground.ports.log.held(
		ground.aHold("late", { startAt: T0 + 9_000_000 }),
	);
	await ground.ports.log.held(ground.aHold("soon"));
	const list = await listHeldStarts(ground.ports)(ada, {
		spaceId: ground.spaceId,
	});
	expect(list.map((one) => one.holdId)).toEqual(["soon", "late"]);
	expect(list[0]).toEqual({
		holdId: "soon",
		projectId: "p1",
		scheduleId: null,
		flowName: "night",
		startedBy: "person-ada",
		at: T0,
		startAt: T0 + 3_600_000,
		latest: T0 + 3 * 3_600_000,
		share: 55,
	});
	expect(
		await listHeldStarts(ground.ports)(ada, {
			spaceId: ground.spaceId,
			projectId: "p2",
		}),
	).toEqual([]);
});

test("a Device lists the starts that wait on its Host too", async () => {
	const ground = await heldGround();
	const ada = ground.access.as("member", ground.spaceId);
	await ground.ports.log.held(
		ground.aHold("here", { startAt: T0 + 7_200_000 }),
	);
	ground.ports.host.keeps(ground.spaceId, [
		{
			holdId: "on-host",
			projectId: "p1",
			scheduleId: "review",
			flowName: "review",
			startedBy: null,
			at: T0,
			startAt: T0 + 3_600_000,
			latest: T0 + 7_200_000,
			share: 61,
		},
	]);
	const list = await listHeldStarts(ground.ports)(ada, {
		spaceId: ground.spaceId,
	});
	expect(list.map((one) => one.holdId)).toEqual(["on-host", "here"]);
});

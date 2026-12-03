import { expect, test } from "bun:test";
import { heldGround } from "../test-support";
import { cancelHeldStart } from "./cancel-held-start";

test("Remove ends the hold without a run, and a viewer cannot", async () => {
	const ground = await heldGround();
	await ground.ports.log.held(ground.aHold("h1"));
	const request = { spaceId: ground.spaceId, holdId: "h1" };
	const viewer = ground.access.as("viewer", ground.spaceId);
	await expect(
		cancelHeldStart(ground.ports)(viewer, request),
	).rejects.toThrow();
	expect(await ground.ports.log.open()).toHaveLength(1);
	const ada = ground.access.as("member", ground.spaceId);
	await cancelHeldStart(ground.ports)(ada, request);
	expect(ground.ports.runs.started).toEqual([]);
	expect(await ground.ports.log.open()).toEqual([]);
	expect((await ground.ends()).map((e) => e.payload)).toEqual([
		{
			holdId: "h1",
			projectId: "p1",
			how: "cancelled",
			runId: null,
			error: null,
		},
	]);
});

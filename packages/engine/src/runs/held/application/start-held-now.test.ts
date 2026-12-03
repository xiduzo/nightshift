import { describe, expect, test } from "bun:test";
import { NIGHT_SHIFT } from "../../../contract";
import { heldGround } from "../test-support";
import { startHeldNow } from "./start-held-now";

async function setUp() {
	const ground = await heldGround();
	await ground.ports.log.held(ground.aHold("h1"));
	const ada = ground.access.as("member", ground.spaceId);
	return { ...ground, ada, request: { spaceId: ground.spaceId, holdId: "h1" } };
}

describe("a person ends a held start", () => {
	test("Start now starts the run as its person and ends the hold", async () => {
		const { ports, ada, request, spaceId, ends } = await setUp();
		expect(await startHeldNow(ports)(ada, request)).toEqual({
			runId: "run-1",
		});
		expect(ports.runs.started).toEqual([
			{
				actor: NIGHT_SHIFT,
				request: {
					projectId: "p1",
					flowName: "night",
					startedBy: "person-ada",
					spaceId,
				},
			},
		]);
		expect((await ends()).map((e) => e.payload)).toEqual([
			{
				holdId: "h1",
				projectId: "p1",
				how: "person",
				runId: "run-1",
				error: null,
			},
		]);
		await expect(startHeldNow(ports)(ada, request)).rejects.toThrow(
			"This start does not wait any more.",
		);
	});

	test("a viewer cannot start it", async () => {
		const { ports, request, access, spaceId } = await setUp();
		const viewer = access.as("viewer", spaceId);
		await expect(startHeldNow(ports)(viewer, request)).rejects.toThrow();
		expect(await ports.log.open()).toHaveLength(1);
	});

	test("a start that waits on the Host starts there", async () => {
		const ground = await heldGround();
		ground.ports.host.keeps(ground.spaceId, []);
		const ada = ground.access.as("member", ground.spaceId);
		expect(
			await startHeldNow(ground.ports)(ada, {
				spaceId: ground.spaceId,
				holdId: "on-host",
			}),
		).toEqual({ runId: "host-run-on-host" });
		expect(ground.ports.host.asked).toEqual(["start on-host"]);
	});
});

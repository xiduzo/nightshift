import { expect, test } from "bun:test";
import { heldGround } from "../../test-support";
import { drizzleHeldStartLog } from "./drizzle-held-start-log";

test("a held start is open until it ends", async () => {
	const ground = await heldGround();
	const { log } = ground.ports;
	const first = ground.aHold("h1", {
		input: { projectId: "p1", flowName: "night", inputs: { topic: "x" } },
	});
	await log.held(first);
	await log.held(ground.aHold("h2", { startedBy: null }));
	expect(await log.open()).toEqual([
		first,
		ground.aHold("h2", { startedBy: null }),
	]);
	await log.ended({
		holdId: "h1",
		projectId: "p1",
		how: "cancelled",
		runId: null,
		error: null,
	});
	expect((await log.open()).map((open) => open.holdId)).toEqual(["h2"]);
});

test("an open start outlives a restart", async () => {
	const ground = await heldGround();
	await ground.ports.log.held(ground.aHold("h1"));
	const again = drizzleHeldStartLog({ db: ground.db, log: ground.append });
	expect((await again.open()).map((o) => o.holdId)).toEqual(["h1"]);
});

test("the log keeps the person apart from the start request", async () => {
	const ground = await heldGround();
	await ground.ports.log.held(ground.aHold("h1"));
	const [held] = await drizzleHeldStartLog({
		db: ground.db,
		log: ground.append,
	}).open();
	expect(held?.startedBy).toBe("person-ada");
	expect(held?.input).toEqual({ projectId: "p1", flowName: "night" });
});

test("a move gives an open start its new hour, also after a restart", async () => {
	const ground = await heldGround();
	const { log } = ground.ports;
	await log.held(ground.aHold("h1"));
	await log.held(ground.aHold("h2"));
	await log.ended({
		holdId: "h2",
		projectId: "p1",
		how: "cancelled",
		runId: null,
		error: null,
	});
	const later = ground.aHold("h1").startAt + 3_600_000;
	for (const holdId of ["h1", "h2"]) {
		await log.moved({ holdId, projectId: "p1", startAt: later, share: 61 });
	}
	const moved = ground.aHold("h1", { startAt: later, share: 61 });
	expect(await log.open()).toEqual([moved]);
	const again = drizzleHeldStartLog({ db: ground.db, log: ground.append });
	expect(await again.open()).toEqual([moved]);
});

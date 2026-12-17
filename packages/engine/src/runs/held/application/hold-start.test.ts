import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { HERE, heldGround, T0 } from "../test-support";
import { holdStart } from "./hold-start";

const NIGHT = { projectId: "p1", flowName: "night" } as const;

async function setUp() {
	const ground = await heldGround();
	const ada = ground.access.as("member", ground.spaceId);
	return { ...ground, ada, hold: holdStart(ground.ports) };
}

describe("a start that waits for a cleaner hour", () => {
	test("holds the start until the cleanest hour of the wait", async () => {
		const { ports, ada, hold, spaceId } = await setUp();
		ports.hours.picks({
			at: T0 + 2 * HOUR_MS,
			share: 61,
			source: "forecast",
			now: false,
		});
		const result = await hold(ada, { spaceId, input: NIGHT, waitMinutes: 360 });
		expect(result).toEqual({
			kind: "held",
			held: {
				holdId: "hold-1",
				projectId: "p1",
				scheduleId: null,
				flowName: "night",
				startedBy: ada.personId,
				at: T0,
				startAt: T0 + 2 * HOUR_MS,
				latest: T0 + 6 * HOUR_MS,
				share: 61,
			},
		});
		expect(ports.runs.started).toEqual([]);
		expect(await ports.log.open()).toMatchObject([
			{ walkerId: HERE, spaceId, input: NIGHT },
		]);
	});

	test("starts at once when this hour is the cleanest", async () => {
		const { ports, ada, hold, spaceId } = await setUp();
		ports.hours.picks({ at: T0, share: 70, source: "forecast", now: true });
		const result = await hold(ada, { spaceId, input: NIGHT, waitMinutes: 360 });
		expect(result).toMatchObject({ kind: "run", run: { id: "run-1" } });
		expect(ports.runs.started[0]?.request).toEqual({
			...NIGHT,
			startedBy: ada.personId,
			spaceId,
		});
		expect(await ports.log.open()).toEqual([]);
	});

	test("starts at once without a forecast", async () => {
		const { ada, hold, spaceId } = await setUp();
		const result = await hold(ada, { spaceId, input: NIGHT, waitMinutes: 60 });
		expect(result.kind).toBe("run");
	});

	test("never waits past the stop time", async () => {
		const { ports, ada, hold, spaceId } = await setUp();
		ports.hours.picks({
			at: T0 + HOUR_MS,
			share: 50,
			source: "forecast",
			now: false,
		});
		const result = await hold(ada, {
			spaceId,
			input: { ...NIGHT, stopAt: T0 + 2 * HOUR_MS },
			waitMinutes: 360,
		});
		expect(result.kind === "held" && result.held.latest).toBe(T0 + 2 * HOUR_MS);
	});

	test("refuses a wait out of range, and a viewer", async () => {
		const { ports, ada, hold, spaceId, access } = await setUp();
		await expect(
			hold(ada, { spaceId, input: NIGHT, waitMinutes: 5 }),
		).rejects.toThrow("Wait at least 15 minutes.");
		const viewer = access.as("viewer", spaceId);
		await expect(
			hold(viewer, { spaceId, input: NIGHT, waitMinutes: 60 }),
		).rejects.toThrow();
		expect(await ports.log.open()).toEqual([]);
	});
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Command } from "@langchain/langgraph";
import {
	failingScript,
	fakeHarness,
	reportingScript,
} from "@nightshift/agents/testing";
import type { FlowNode } from "@nightshift/flows";
import { fallbackKey, type RunFallbacks } from "../../contract";
import type { Device } from "../../device/types";
import {
	agent,
	command,
	drive,
	flowOf,
	type Harness,
	payloads,
	placementOn,
	startRun,
} from "../../testing/graph";
import {
	createSandbox,
	type Sandbox,
	TEST_DEVICE_ID,
	testDevice,
} from "../../testing/test-support";

let sandbox: Sandbox;
beforeEach(async () => {
	sandbox = await createSandbox();
});
afterEach(async () => {
	await sandbox.cleanup();
});

type Seen = { at: string; run: unknown }[];

function recording(h: Harness, seen: Seen): Device {
	const device = testDevice(h.local, TEST_DEVICE_ID, "here");
	return {
		...device,
		exec: (input) => {
			seen.push({ at: "here", run: input.run });
			return device.exec(input);
		},
		session: (input) => {
			seen.push({ at: "here", run: input.run });
			return device.session(input);
		},
	};
}

function awayDevice(h: Harness, seen: Seen) {
	const away = { online: false };
	const device = testDevice(h.local, "away", "away");
	return {
		away,
		device: {
			...device,
			state: async () => ({ online: away.online }),
			session: (input) => {
				seen.push({ at: "away", run: input.run });
				return device.session(input);
			},
		} as Device,
	};
}

const stepRunOf = (h: Harness) => ({
	spaceId: sandbox.spaceId,
	projectId: "project-1",
	runId: h.runId,
});

const onAway = <N extends FlowNode>(node: N): N => ({
	...node,
	device: "away",
});

function plannedOnAway(
	h: Harness,
	node: FlowNode,
	fallbacks: Partial<RunFallbacks> = {},
): void {
	h.ctx.run = {
		...h.ctx.run,
		deviceNames: JSON.stringify({
			[h.ctx.run.deviceId ?? ""]: "Mac",
			away: "away",
			[TEST_DEVICE_ID]: "here",
		}),
		fallbacks: JSON.stringify({
			run: [],
			nodes: { [fallbackKey(node)]: [{ id: TEST_DEVICE_ID, name: "here" }] },
			...fallbacks,
		}),
	};
}

function devicesOf(away: Device, here: Device) {
	return placementOn((id) => (id === "away" ? away : here));
}

describe("a step another Device takes over", () => {
	test("while the run walks: it runs on the next Device, and the run warns", async () => {
		const work = onAway(command("work", "true"));
		const h = await startRun(sandbox, flowOf([work]));
		const seen: Seen = [];
		const { device } = awayDevice(h, seen);
		plannedOnAway(h, work);
		h.ctx.placement = devicesOf(device, recording(h, seen));

		const done = await drive(h, { inputs: {} });

		expect(done.state.ended?.status).toBe("finished");
		expect(seen).toEqual([{ at: "here", run: stepRunOf(h) }]);
		const logged = await h.events();
		expect(payloads(logged, "StepMoved")).toEqual([
			{ from: "away", to: TEST_DEVICE_ID },
		]);
		expect(payloads(logged, "RunWarned")).toEqual([
			{
				kind: "device-fallback",
				message:
					"away is offline. here takes over this step. Space and project secrets work there. Secrets saved only on another computer do not.",
			},
		]);
	});

	test("to the Host: the warning says Personal secrets do not work there", async () => {
		const work = onAway(command("work", "true"));
		const h = await startRun(sandbox, flowOf([work]));
		const { device } = awayDevice(h, []);
		plannedOnAway(h, work, { hostId: TEST_DEVICE_ID });
		h.ctx.placement = devicesOf(device, recording(h, []));

		await drive(h, { inputs: {} });

		expect(payloads(await h.events(), "RunWarned")[0]?.message).toBe(
			"away is offline. here takes over this step. Space and project secrets work there. Personal secrets and secrets saved on another computer do not.",
		);
	});

	test("only to a fallback that can take it now: one that is offline, or lacks what the step needs, is passed over and the step waits", async () => {
		const work = onAway(agent("worker", "Work.", { harness: "codex" }));
		const h = await startRun(sandbox, flowOf([work]));
		const { device } = awayDevice(h, []);
		plannedOnAway(h, work);
		h.ctx.placement = devicesOf(device, recording(h, []));

		const first = await drive(h, { inputs: {} });

		expect(first.parked[0]).toMatchObject({
			kind: "wait",
			reason: "device-offline",
		});
		expect(payloads(await h.events(), "StepMoved")).toEqual([]);
	});

	test("that goes on later: it stays where it moved to, also when its first Device is back", async () => {
		const harness = fakeHarness((_input, call: number) =>
			call === 0 ? failingScript("boom") : reportingScript("pass", "Fixed"),
		);
		const work = onAway(agent("worker", "Work."));
		const h = await startRun(sandbox, flowOf([work]), { harness });
		const seen: Seen = [];
		const { away, device } = awayDevice(h, seen);
		plannedOnAway(h, work);
		h.ctx.placement = devicesOf(device, recording(h, seen));

		const first = await drive(h, { inputs: {} });
		const [parked] = first.parked;
		expect(parked).toBeDefined();
		away.online = true;

		const second = await drive(
			h,
			new Command({ resume: { kind: "resume", prompt: "Try again" } }),
		);

		expect(second.state.ended?.status).toBe("finished");
		expect(harness.calls[1]?.resumeSessionId).toBe("fake-session-1");
		expect(seen.map((s) => s.at)).toEqual(["here", "here"]);
		expect(payloads(await h.events(), "StepMoved")).toHaveLength(1);
	});
});

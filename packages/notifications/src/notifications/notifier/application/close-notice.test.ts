import { describe, expect, test } from "bun:test";
import { utc } from "@nightshift/time/testing";
import { notifier } from "../test-support";
import { closeNotice } from "./close-notice";
import { tellPeople } from "./tell-people";

const SPACE = "space-1";
const NOON = utc(2026, 9, 21, 12, 0);

async function setup() {
	const n = await notifier();
	n.ports.time = NOON;
	return n;
}

describe("closeNotice", () => {
	test("the open pages of the Space first, then each push that went out, then the entry is withdrawn", async () => {
		const n = await setup();
		const order: string[] = [];
		const web = n.ports.targets.add("ada", "web");
		await n.openGate("run-1", "step-1");
		const inAppWithdraw = n.ports.inApp.withdraw;
		n.ports.inApp.withdraw = async (target, key) => {
			order.push(`in-app ${target.personId}`);
			await inAppWithdraw(target, key);
		};
		const pushWithdraw = n.ports.pushes.web.withdraw;
		n.ports.pushes.web.withdraw = async (target, key) => {
			order.push(`push ${target.id}`);
			await pushWithdraw(target, key);
		};

		n.ports.time += 60_000;
		await n.close({ spaceId: SPACE, key: "run-1:step-1" });

		expect(order).toEqual(["in-app ada", "in-app bob", `push ${web.id}`]);
		expect(await n.ports.deliveries.entry("ada", "run-1:step-1")).toMatchObject(
			{
				status: "withdrawn",
				heldFor: [],
				withdrawnAt: NOON + 60_000,
			},
		);
	});

	test("a push that still waits, and went nowhere yet, is dropped", async () => {
		const n = await setup();
		n.ports.targets.add("ada", "expo");
		n.ports.inApp.setActive("ada", true);
		await n.openGate("run-1", "step-1");

		await n.close({ spaceId: SPACE, key: "run-1:step-1" });

		expect(n.ports.pushes.expo.calls).toEqual([]);
		expect(await n.ports.deliveries.entry("ada", "run-1:step-1")).toMatchObject(
			{
				status: "dropped",
				heldFor: [],
			},
		);
	});

	test("a key nobody got withdraws only on the open pages", async () => {
		const n = await setup();

		await n.close({ spaceId: SPACE, key: "run-9:step-9" });

		expect(n.ports.inApp.of("ada")).toEqual([
			{ call: "withdraw", key: "run-9:step-9" },
		]);
		expect(n.ports.inApp.of("cy")).toEqual([]);
	});

	test("a Gate answered while its push is on its way withdraws that push after it went out", async () => {
		const n = await setup();
		const order: string[] = [];
		const web = n.ports.targets.add("ada", "web");
		let answer = () => {};
		const answered = new Promise<void>((resolve) => {
			answer = resolve;
		});
		n.ports.pushes.web.send = async (target) => {
			await answered;
			order.push(`push ${target.id}`);
			return "sent";
		};
		n.ports.pushes.web.withdraw = async (target) => {
			order.push(`withdraw ${target.id}`);
		};
		const tell = tellPeople(n.ports);
		const close = closeNotice(n.ports);

		await tell({
			kind: "gate-opened",
			key: "run-1:step-1",
			ids: { spaceId: SPACE, runId: "run-1", stepId: "step-1" },
		});
		await close({ spaceId: SPACE, key: "run-1:step-1" });
		expect(n.ports.inApp.of("ada").at(-1)).toEqual({
			call: "withdraw",
			key: "run-1:step-1",
		});
		expect(order).toEqual([]);

		answer();
		await n.ports.lanes.idle();
		expect(order).toEqual([`push ${web.id}`, `withdraw ${web.id}`]);
		expect(await n.ports.deliveries.entry("ada", "run-1:step-1")).toMatchObject(
			{ status: "withdrawn" },
		);
	});
});

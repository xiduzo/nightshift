import { beforeEach, describe, expect, test } from "bun:test";
import { type HeldStartView, HostUnreachableError } from "../../../../contract";
import type { HostHolds } from "../../application/ports";

export type HostHoldsUnderTest = {
	host: HostHolds;
	keeps(spaceId: string, holds: HeldStartView[]): void;
	asked(): readonly string[];
};

function aView(holdId: string, projectId: string): HeldStartView {
	return {
		holdId,
		projectId,
		scheduleId: null,
		flowName: "night",
		startedBy: "person-ada",
		at: 1_000,
		startAt: 2_000,
		latest: 3_000,
		share: 40,
	};
}

export function hostHoldsContract(
	name: string,
	make: () => HostHoldsUnderTest,
	alone: () => HostHolds,
): void {
	describe(`HostHolds contract: ${name}`, () => {
		let under: HostHoldsUnderTest;
		beforeEach(() => {
			under = make();
		});

		test("a Space is hosted elsewhere when a Host keeps it", async () => {
			expect(await under.host.hostedElsewhere("space-1")).toBe(false);
			under.keeps("space-1", []);
			expect(await under.host.hostedElsewhere("space-1")).toBe(true);
		});

		test("the Host gives the held starts of a Space, or of one project in it", async () => {
			under.keeps("space-1", [aView("h1", "p1"), aView("h2", "p2")]);
			expect(
				(await under.host.list({ spaceId: "space-1" })).map((v) => v.holdId),
			).toEqual(["h1", "h2"]);
			expect(
				await under.host.list({ spaceId: "space-1", projectId: "p2" }),
			).toEqual([aView("h2", "p2")]);
		});

		test("Start now and cancel reach the Host", async () => {
			under.keeps("space-1", [aView("h1", "p1")]);
			const { runId } = await under.host.startNow({
				spaceId: "space-1",
				holdId: "h1",
			});
			expect(runId).toBeString();
			await under.host.cancel({ spaceId: "space-1", holdId: "h1" });
			expect(under.asked()).toEqual(["start h1", "cancel h1"]);
		});

		test("without a Host to reach, the list is empty and Start now and cancel are refused", async () => {
			const host = alone();
			expect(await host.list({ spaceId: "space-1" })).toEqual([]);
			await expect(
				host.startNow({ spaceId: "space-1", holdId: "h1" }),
			).rejects.toBeInstanceOf(HostUnreachableError);
			await expect(
				host.cancel({ spaceId: "space-1", holdId: "h1" }),
			).rejects.toBeInstanceOf(HostUnreachableError);
		});
	});
}

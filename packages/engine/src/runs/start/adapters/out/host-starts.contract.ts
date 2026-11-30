import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { HostUnreachableError } from "../../../../contract";
import type { HostStarts } from "../../application/ports";

export type HostStartsUnderTest = {
	hosts: HostStarts;
	started(): readonly unknown[];
	rowArrives(runId: string): Promise<void>;
	eventArrives(runId: string): Promise<void>;
	close(): Promise<void>;
};

export type HostStartsAlone = () => HostStarts;

export function hostStartsContract(
	name: string,
	make: () => Promise<HostStartsUnderTest>,
	alone: HostStartsAlone,
): void {
	describe(`HostStarts contract: ${name}`, () => {
		let under: HostStartsUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("the Host takes the start with its Space, and gives the run's id", async () => {
			const input = {
				projectId: "project-1",
				flowName: "watch",
				spaceId: "space-1",
			};
			const { runId } = await under.hosts.start(input);
			expect(runId).toBeString();
			expect(under.started()).toEqual([input]);
		});

		test("a run has not arrived until its row and its first event are here", async () => {
			const { runId } = await under.hosts.start({
				projectId: "project-1",
				flowName: "watch",
				spaceId: "space-1",
			});
			const where = { runId, spaceId: "space-1", projectId: "project-1" };
			expect(await under.hosts.arrived(where)).toBeNull();
			await under.rowArrives(runId);
			expect(await under.hosts.arrived(where)).toBeNull();
			await under.eventArrives(runId);
			expect((await under.hosts.arrived(where))?.id).toBe(runId);
		});

		test("without a Host to reach, a start is refused", async () => {
			await expect(
				alone().start({
					projectId: "project-1",
					flowName: "watch",
					spaceId: "space-1",
				}),
			).rejects.toBeInstanceOf(HostUnreachableError);
		});
	});
}

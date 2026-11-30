import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { RunRecords } from "../../application/ports";

export type RunRecordsUnderTest = {
	records: RunRecords;
	spaceId: string;
	otherSpaceId: string;
	add(run: { id: string; spaceId: string }): Promise<void>;
	moveAway(runId: string, to: string): Promise<void>;
	close(): Promise<void>;
};

export function runRecordsContract(
	name: string,
	make: () => Promise<RunRecordsUnderTest>,
): void {
	describe(`RunRecords contract: ${name}`, () => {
		let under: RunRecordsUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("an unknown id is null", async () => {
			expect(await under.records.find("run-nobody-has")).toBeNull();
		});

		test("a run carries the Space of its project", async () => {
			await under.add({ id: "run-1", spaceId: under.spaceId });
			await under.add({ id: "run-2", spaceId: under.otherSpaceId });
			expect((await under.records.find("run-1"))?.spaceId).toBe(under.spaceId);
			expect((await under.records.find("run-2"))?.spaceId).toBe(
				under.otherSpaceId,
			);
			expect((await under.records.find("run-1"))?.id).toBe("run-1");
		});

		test("walkedHere follows a WalkerMoved", async () => {
			await under.add({ id: "run-1", spaceId: under.spaceId });
			const before = await under.records.find("run-1");
			if (!before) throw new Error("the run is not there");
			expect(await under.records.walkedHere(before)).toBe(true);

			await under.moveAway("run-1", "device-elsewhere");
			const after = await under.records.find("run-1");
			if (!after) throw new Error("the run is not there");
			expect(after.walkerId).toBe("device-elsewhere");
			expect(await under.records.walkedHere(after)).toBe(false);
		});
	});
}

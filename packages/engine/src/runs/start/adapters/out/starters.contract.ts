import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { RunRow } from "../../../../log";
import type { Starters } from "../../application/ports";

export type StartersUnderTest = {
	starters: Starters;
	selfName: string;
	person(id: string, name: string, email: string): Promise<void>;
	started(runId: string, personId: string): Promise<RunRow>;
	close(): Promise<void>;
};

export function startersContract(
	name: string,
	make: () => Promise<StartersUnderTest>,
): void {
	describe(`Starters contract: ${name}`, () => {
		let under: StartersUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("a run's summary names this computer as its Walker, and its Device", async () => {
			await under.person("person-carol", "Carol", "carol@example.com");
			const row = await under.started("run-1", "person-carol");
			const here = await under.starters.summary(row, {
				id: row.walkerId,
				name: "whatever",
			});
			expect(here).toMatchObject({
				id: "run-1",
				walker: { id: row.walkerId, name: under.selfName, thisDevice: true },
				device: { id: row.walkerId, name: under.selfName, thisDevice: true },
			});
			const elsewhere = await under.starters.summary(row, {
				id: "laptop",
				name: "Laptop",
			});
			expect(elsewhere.device).toEqual({
				id: "laptop",
				name: "Laptop",
				thisDevice: false,
			});
		});
	});
}

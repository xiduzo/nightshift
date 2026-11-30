import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SpaceKeeper } from "../../application/ports";

export type SpaceKeeperUnderTest = {
	keeper: SpaceKeeper;
	link(up: boolean): void;
	close(): Promise<void>;
};

export function spaceKeeperContract(
	name: string,
	make: () => Promise<SpaceKeeperUnderTest>,
): void {
	describe(`SpaceKeeper contract: ${name}`, () => {
		let under: SpaceKeeperUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("a Space this Replica keeps is not hosted elsewhere, and has no Host to reach", async () => {
			under.link(true);
			expect(await under.keeper.hostedElsewhere("space-own")).toBe(false);
			expect(await under.keeper.hostOf("space-own")).toBeNull();
			expect(await under.keeper.reachable("space-own")).toBe(false);
		});

		test("a Space a Host keeps names its Host, which this computer reaches while its Link is up", async () => {
			expect(await under.keeper.hostedElsewhere("space-host")).toBe(true);
			expect(await under.keeper.hostOf("space-host")).toBe("host-h");
			under.link(true);
			expect(await under.keeper.reachable("space-host")).toBe(true);
			under.link(false);
			expect(await under.keeper.reachable("space-host")).toBe(false);
		});
	});
}

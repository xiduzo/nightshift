import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SpacePolicies } from "../../application/ports";

export type SpacePoliciesUnderTest = {
	spacePolicies: SpacePolicies;
	usageOf(spaceId: string): Promise<boolean | undefined>;
	close(): Promise<void>;
};

export function spacePoliciesContract(
	name: string,
	make: () => Promise<SpacePoliciesUnderTest>,
): void {
	describe(`SpacePolicies contract: ${name}`, () => {
		let under: SpacePoliciesUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("usage is on in every Space until one turns it off", async () => {
			const before = await under.spacePolicies.usageOn();
			expect(before.length).toBeGreaterThanOrEqual(2);
			expect(before).not.toContain(false);
			expect(await under.spacePolicies.setUsage("mine", false)).toBe(true);
			expect(await under.usageOf("mine")).toBe(false);
			const after = await under.spacePolicies.usageOn();
			expect(after.filter((on) => !on)).toEqual([false]);
			expect(after).toHaveLength(before.length);
		});

		test("a Space a Host keeps does not change here", async () => {
			expect(await under.spacePolicies.setUsage("hosted", false)).toBe(false);
			expect(await under.usageOf("hosted")).toBeUndefined();
		});
	});
}

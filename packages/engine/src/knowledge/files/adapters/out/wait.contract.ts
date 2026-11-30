import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Wait } from "../../application/ports";

export type WaitUnderTest = {
	wait: Wait;
	close(): Promise<void>;
};

export function waitContract(
	name: string,
	make: () => Promise<WaitUnderTest>,
): void {
	describe(`Wait contract: ${name}`, () => {
		let under: WaitUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("a short wait ends", async () => {
			expect(await under.wait.wait(1)).toBeUndefined();
		});
	});
}

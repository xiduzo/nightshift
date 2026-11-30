import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Workplaces } from "../../application/ports";

export type WorkplacesUnderTest = {
	workplaces: Workplaces;
	folder(): Promise<string>;
	file(): Promise<string>;
	nothing(): string;
	close(): Promise<void>;
};

export function workplacesContract(
	name: string,
	make: () => Promise<WorkplacesUnderTest>,
): void {
	describe(`Workplaces contract: ${name}`, () => {
		let under: WorkplacesUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("a folder is there", async () => {
			expect(await under.workplaces.there(await under.folder())).toBe(true);
		});

		test("a file is not a folder", async () => {
			expect(await under.workplaces.there(await under.file())).toBe(false);
		});

		test("a path with nothing at it is not there", async () => {
			expect(await under.workplaces.there(under.nothing())).toBe(false);
		});
	});
}

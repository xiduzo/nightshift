import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { NotTopicsFile } from "../../application/ports";

export type NotTopicsFileUnderTest = {
	notTopicsFile: NotTopicsFile;
	close(): Promise<void>;
};

export function notTopicsFileContract(
	name: string,
	make: () => Promise<NotTopicsFileUnderTest>,
): void {
	describe(`NotTopicsFile contract: ${name}`, () => {
		let under: NotTopicsFileUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("a project with no file reads null", async () => {
			expect(await under.notTopicsFile.read("p1")).toBeNull();
		});

		test("reads back what it wrote, whole, for that project only", async () => {
			await under.notTopicsFile.write("p1", "first\n");
			await under.notTopicsFile.write("p1", "second\n");
			expect(await under.notTopicsFile.read("p1")).toBe("second\n");
			expect(await under.notTopicsFile.read("p2")).toBeNull();
		});
	});
}

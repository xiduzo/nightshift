import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { FolderChanges } from "../../application/ports";

export type FolderChangesUnderTest = {
	folderChanges: FolderChanges;
	ensure(projectId: string): Promise<void>;
	put(projectId: string, path: string, text: string): Promise<void>;
	remove(projectId: string): Promise<void>;
	close(): Promise<void>;
};

export function folderChangesContract(
	name: string,
	make: () => Promise<FolderChangesUnderTest>,
): void {
	describe(`FolderChanges contract: ${name}`, () => {
		let under: FolderChangesUnderTest;
		let changes: FolderChanges;
		beforeEach(async () => {
			under = await make();
			changes = under.folderChanges;
			await under.ensure("p1");
			await under.put("p1", "notes/a.md", "A car.");
		});
		afterEach(async () => {
			await under.close();
		});

		test("without a watch, or for a folder that is not there, nothing counts as unchanged", async () => {
			expect(changes.mark("p1")).toBe(false);
			expect(await changes.unchanged("p1")).toBe(false);
			changes.watch("p2");
			expect(changes.mark("p2")).toBe(false);
			expect(await changes.unchanged("p2")).toBe(false);
		});

		test("a watch stays unchanged until a file changes at any depth, and a mark forgets what it saw", async () => {
			changes.watch("p1");
			await changes.unchanged("p1");
			expect(changes.mark("p1")).toBe(true);
			expect(await changes.unchanged("p1")).toBe(true);
			expect(await changes.unchanged("p1")).toBe(true);

			await under.put("p1", "notes/a.md", "A kitten.");
			expect(await changes.unchanged("p1")).toBe(false);
			expect(await changes.unchanged("p1")).toBe(false);
			expect(changes.mark("p1")).toBe(true);
			expect(await changes.unchanged("p1")).toBe(true);

			await under.put("p1", "new/deeper/b.md", "Money.");
			expect(await changes.unchanged("p1")).toBe(false);
			changes.mark("p1");
			await under.put("p1", "new/deeper/b.md", "More money.");
			expect(await changes.unchanged("p1")).toBe(false);
		});

		test("a folder that went, or that came back, is a change", async () => {
			changes.watch("p1");
			changes.mark("p1");
			await under.remove("p1");
			expect(await changes.unchanged("p1")).toBe(false);
			await under.ensure("p1");
			changes.watch("p1");
			await changes.unchanged("p1");
			expect(changes.mark("p1")).toBe(true);
			await under.remove("p1");
			await under.ensure("p1");
			expect(await changes.unchanged("p1")).toBe(false);
		});

		test("a stopped watch counts nothing as unchanged", async () => {
			changes.watch("p1");
			changes.stop("p1");
			expect(changes.mark("p1")).toBe(false);
			expect(await changes.unchanged("p1")).toBe(false);
		});
	});
}

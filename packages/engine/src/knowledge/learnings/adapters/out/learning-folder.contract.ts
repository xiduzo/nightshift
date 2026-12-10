import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { LearningFolder } from "../../application/ports";

export type LearningFolderUnderTest = {
	folder: LearningFolder;
	backupText(place: string, path: string): Promise<string | null>;
	close(): Promise<void>;
};

const FILE = "learnings/proposed/run-1.s1.md";

export function learningFolderContract(
	name: string,
	make: () => Promise<LearningFolderUnderTest>,
): void {
	describe(`LearningFolder contract: ${name}`, () => {
		let under: LearningFolderUnderTest;
		beforeEach(async () => {
			under = await make();
		});
		afterEach(async () => {
			await under.close();
		});

		test("a file never written is not there", async () => {
			expect(await under.folder.has("p1", FILE)).toBe(false);
			expect(await under.folder.bytes("p1", FILE)).toBeNull();
			expect(await under.folder.text("p1", FILE)).toBeNull();
		});

		test("appends to a file, and makes it and its folders first", async () => {
			await under.folder.append("p1", FILE, "- One.\n");
			await under.folder.append(
				"p1",
				FILE,
				new TextEncoder().encode("- Two.\n"),
			);
			expect(await under.folder.has("p1", FILE)).toBe(true);
			expect(await under.folder.text("p1", FILE)).toBe("- One.\n- Two.\n");
			expect(
				new TextDecoder().decode(
					(await under.folder.bytes("p1", FILE)) ?? undefined,
				),
			).toBe("- One.\n- Two.\n");
			expect(await under.folder.has("p2", FILE)).toBe(false);
		});

		test("writes a file whole, and removes it", async () => {
			await under.folder.append("p1", FILE, "- One.\n- Two.\n");
			await under.folder.write("p1", FILE, "- Two.\n");
			expect(await under.folder.text("p1", FILE)).toBe("- Two.\n");
			await under.folder.remove("p1", FILE);
			expect(await under.folder.has("p1", FILE)).toBe(false);
			await under.folder.remove("p1", FILE);
		});

		test("lists the files of a folder at any depth, and none of another", async () => {
			expect(await under.folder.paths("p1", "learnings/accepted")).toEqual([]);
			await under.folder.append("p1", "learnings/accepted/b.md", "- B.\n");
			await under.folder.append(
				"p1",
				"learnings/accepted/flows/nightly/a.md",
				"- A.\n",
			);
			await under.folder.append("p1", "learnings/accepted-old/c.md", "- C.\n");
			await under.folder.append("p1", FILE, "- One.\n");
			await under.folder.append("p2", "learnings/accepted/d.md", "- D.\n");
			expect(await under.folder.paths("p1", "learnings/accepted")).toEqual([
				"learnings/accepted/b.md",
				"learnings/accepted/flows/nightly/a.md",
			]);
		});

		test("backs a folder up beside the knowledge, once for each name", async () => {
			const kept = "learnings/accepted/flows/nightly/a.md";
			expect(await under.folder.backup("p1", "learnings", "first")).toBeNull();
			await under.folder.append("p1", kept, "- A.\n");
			await under.folder.append("p1", "sources/page.md", "A page.\n");
			const place = await under.folder.backup("p1", "learnings", "first");
			if (place === null) throw new Error("no backup");
			await under.folder.write("p1", kept, "- Changed.\n");
			expect(await under.backupText(place, kept)).toBe("- A.\n");
			expect(await under.backupText(place, "sources/page.md")).toBeNull();
			expect(await under.folder.paths("p1", "learnings")).toEqual([kept]);
			expect(under.folder.backup("p1", "learnings", "first")).rejects.toThrow();
			expect(await under.backupText(place, kept)).toBe("- A.\n");
		});
	});
}

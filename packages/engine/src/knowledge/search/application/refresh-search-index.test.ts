import { describe, expect, spyOn, test } from "bun:test";
import { inMemorySearchPorts } from "../adapters/out/in-memory-neighbours";
import { CURRENT_FOR_MS } from "../domain/current-index";
import { refreshSearchIndex } from "./refresh-search-index";

function refreshPorts(watchFrom = Number.POSITIVE_INFINITY) {
	const ports = inMemorySearchPorts();
	const changed: [string, number][] = [];
	const prepared: string[] = [];
	const dir = ports.folders.folder("p1");
	const scan = spyOn(ports.folders, "scan");
	const time = { now: 42 };
	return {
		...ports,
		scan,
		time,
		dir,
		changed,
		prepared,
		refresh: refreshSearchIndex({
			folders: ports.folders,
			texts: ports.fileTexts,
			splitter: ports.sectionSplitter,
			index: ports.index,
			changes: ports.folderChanges,
			refreshing: new Map(),
			current: new Map(),
			watchFrom,
			states: {
				sectionsChanged: (projectId, at) => {
					changed.push([projectId, at]);
				},
			},
			prepare: ({ projectId }) => {
				prepared.push(projectId);
			},
			clock: () => time.now,
		}),
	};
}

describe("refreshSearchIndex", () => {
	test("indexes a new file with its title and sections, then queues its vectors", async () => {
		const t = refreshPorts();
		t.folders.put("p1", "a.md", "A car.", 1);
		t.fileTexts.put(t.dir, "a.md", "# Cars\n\nA car.");
		expect(await t.refresh({ projectId: "p1" })).toEqual({
			files: 1,
			indexed: 1,
			removed: 0,
		});
		expect(t.index.fileAt("p1", "a.md")?.title).toBe("Cars");
		expect(t.index.sectionsToEmbed("p1").sections).toEqual([
			expect.objectContaining({ path: "a.md", text: "# Cars\n\nA car." }),
		]);
		expect(t.changed).toEqual([["p1", 42]]);
		expect(t.prepared).toEqual(["p1"]);
	});

	test("reads again only what changed, keeps a file whose hash is the same, and drops what went", async () => {
		const t = refreshPorts();
		t.folders.put("p1", "a.md", "A car.", 1);
		t.folders.put("p1", "b.md", "A kitten.", 1);
		t.fileTexts.put(t.dir, "a.md", "A car.");
		t.fileTexts.put(t.dir, "b.md", "A kitten.");
		await t.refresh({ projectId: "p1" });
		expect(await t.refresh({ projectId: "p1" })).toMatchObject({ indexed: 0 });

		t.folders.put("p1", "a.md", "A car.", 2);
		t.folders.take("p1", "b.md");
		t.sectionSplitter.paths.length = 0;
		expect(await t.refresh({ projectId: "p1" })).toEqual({
			files: 1,
			indexed: 1,
			removed: 1,
		});
		expect(t.sectionSplitter.paths).toEqual([]);
		expect([...t.index.files("p1").keys()]).toEqual(["a.md"]);
	});

	test("reads a document by its pages, and leaves out a file it does not index", async () => {
		const t = refreshPorts();
		t.folders.put("p1", "a.pdf", "A pdf.", 1);
		t.folders.put("p1", "b.png", "A png.", 1);
		t.fileTexts.putPages(t.dir, "a.pdf", [
			{ pageContent: "Page one.", metadata: { loc: { pageNumber: 1 } } },
			{ pageContent: "Page two.", metadata: { loc: { pageNumber: 2 } } },
		]);
		expect(await t.refresh({ projectId: "p1" })).toMatchObject({
			files: 1,
			indexed: 1,
		});
		expect(t.fileTexts.read).toEqual(["a.pdf"]);
		expect(
			t.index
				.sectionsToEmbed("p1")
				.sections.map((s) => [s.text, t.index.section(1, s.section_id)?.page]),
		).toEqual([
			["Page one.", 1],
			["Page two.", 2],
		]);
	});

	test("runs one refresh per project at a time: a second asks gets the one that runs", async () => {
		const t = refreshPorts();
		t.folders.put("p1", "a.md", "A car.", 1);
		t.fileTexts.put(t.dir, "a.md", "A car.");
		const first = t.refresh({ projectId: "p1" });
		expect(t.refresh({ projectId: "p1" })).toBe(first);
		await first;
		expect(t.scan).toHaveBeenCalledTimes(1);
		await t.refresh({ projectId: "p1" });
		expect(t.scan).toHaveBeenCalledTimes(2);
	});

	test("lets other work run between the files of a batch, and writes a large batch in parts", async () => {
		const t = refreshPorts();
		const names = ["a.md", "b.md", "c.md", "d.md"];
		for (const name of names) {
			t.folders.put("p1", name, name, 1);
			t.fileTexts.put(t.dir, name, `${name} `.repeat(30_000));
		}
		let turns = 0;
		let on = true;
		const otherWork = () => {
			turns += 1;
			if (on) setImmediate(otherWork);
		};
		setImmediate(otherWork);
		const turnsAtSplit: number[] = [];
		const split = t.sectionSplitter.split;
		t.sectionSplitter.split = (path, content) => {
			turnsAtSplit.push(turns);
			return split(path, content);
		};
		const writes = spyOn(t.index, "writeFiles");

		expect(await t.refresh({ projectId: "p1" })).toMatchObject({ indexed: 4 });
		on = false;
		expect(new Set(turnsAtSplit).size).toBe(names.length);
		expect(writes.mock.calls.map(([, batch]) => batch.length)).toEqual([2, 2]);
		expect([...t.index.files("p1").keys()].sort()).toEqual(names);
	});

	test("takes the caller's look at the folder instead of its own", async () => {
		const t = refreshPorts();
		t.folders.put("p1", "a.md", "A car.", 1);
		t.fileTexts.put(t.dir, "a.md", "A car.");
		const snapshot = await t.folders.scan("p1");
		await t.refresh({ projectId: "p1", snapshot });
		expect(t.scan).toHaveBeenCalledTimes(1);
	});

	describe("a folder of watchFrom files or more", () => {
		function bigFolder() {
			const t = refreshPorts(2);
			for (const path of ["a.md", "b.md"]) {
				t.folders.put("p1", path, `Text of ${path}.`, 1);
				t.fileTexts.put(t.dir, path, `Text of ${path}.`);
			}
			return t;
		}

		test("is walked again only after a change, and each edit, new file and removal shows in the next refresh", async () => {
			const t = bigFolder();
			await t.refresh({ projectId: "p1" });
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(2);
			expect(await t.refresh({ projectId: "p1" })).toEqual({
				files: 2,
				indexed: 0,
				removed: 0,
			});
			expect(t.scan).toHaveBeenCalledTimes(2);

			t.folders.put("p1", "a.md", "A car.", 2);
			t.fileTexts.put(t.dir, "a.md", "A car.");
			expect(await t.refresh({ projectId: "p1" })).toMatchObject({
				indexed: 1,
			});
			expect(
				t.index.sectionsToEmbed("p1").sections.map((s) => s.text),
			).toContain("A car.");
			t.folders.put("p1", "c.md", "A kitten.", 1);
			t.fileTexts.put(t.dir, "c.md", "A kitten.");
			expect(await t.refresh({ projectId: "p1" })).toMatchObject({
				files: 3,
				indexed: 1,
			});
			t.folders.take("p1", "b.md");
			expect(await t.refresh({ projectId: "p1" })).toMatchObject({
				files: 2,
				removed: 1,
			});
			expect([...t.index.files("p1").keys()]).toEqual(["a.md", "c.md"]);
			const walked = t.scan.mock.calls.length;
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(walked);
		});

		test("is walked again after CURRENT_FOR_MS, after a caller's look, after the index opened again, and when it can not be watched", async () => {
			const t = bigFolder();
			await t.refresh({ projectId: "p1" });
			await t.refresh({ projectId: "p1" });
			t.time.now += CURRENT_FOR_MS;
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(3);
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(3);

			await t.refresh({
				projectId: "p1",
				snapshot: await t.folders.scan("p1"),
			});
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(5);

			t.index.close();
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(6);

			t.folderChanges.lose("p1");
			t.folderChanges.watchable = false;
			await t.refresh({ projectId: "p1" });
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(8);
		});

		test("that shrinks below watchFrom is no longer watched", async () => {
			const t = bigFolder();
			await t.refresh({ projectId: "p1" });
			expect(t.folderChanges.watching("p1")).toBe(true);
			t.folders.take("p1", "b.md");
			await t.refresh({ projectId: "p1" });
			expect(t.folderChanges.watching("p1")).toBe(false);
			await t.refresh({ projectId: "p1" });
			expect(t.scan).toHaveBeenCalledTimes(3);
		});
	});

	test("a smaller folder is walked at each refresh and not watched", async () => {
		const t = refreshPorts(3);
		t.folders.put("p1", "a.md", "A car.", 1);
		t.fileTexts.put(t.dir, "a.md", "A car.");
		await t.refresh({ projectId: "p1" });
		await t.refresh({ projectId: "p1" });
		await t.refresh({ projectId: "p1" });
		expect(t.scan).toHaveBeenCalledTimes(3);
		expect(t.folderChanges.watching("p1")).toBe(false);
	});
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fsFolderChanges, type SharedFolderChanges } from "./fs-folder-changes";

const UNDER_LOAD_MS = 60_000;

describe("fsFolderChanges", () => {
	let root: string;
	let shared: SharedFolderChanges;
	const folder = (projectId: string) => join(root, projectId);
	const put = (path: string, text: string) =>
		writeFile(join(folder("p1"), path), text);

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), "nightshift-readers-"));
		await mkdir(join(folder("p1"), "notes"), { recursive: true });
		await put("notes/a.md", "A car.");
		shared = fsFolderChanges(folder, UNDER_LOAD_MS);
	});
	afterEach(async () => {
		shared.close();
		await rm(root, { recursive: true, force: true });
	});

	test("a mark holds only once the watch has seen its first cookie", async () => {
		const sync = shared.reader();
		sync.watch("p1");
		expect(sync.mark("p1")).toBe(false);
		await sync.unchanged("p1");
		expect(sync.mark("p1")).toBe(true);
	});

	test("each reader keeps its own mark on one watch", async () => {
		const search = shared.reader();
		const sync = shared.reader();
		search.watch("p1");
		sync.watch("p1");
		await search.unchanged("p1");
		expect(search.mark("p1")).toBe(true);
		expect(sync.mark("p1")).toBe(true);
		await put("notes/a.md", "A kitten.");
		expect(await search.unchanged("p1")).toBe(false);
		expect(search.mark("p1")).toBe(true);
		expect(await search.unchanged("p1")).toBe(true);
		expect(await sync.unchanged("p1")).toBe(false);
	});

	test("a reader that stops leaves the watch of the other reader", async () => {
		const search = shared.reader();
		const sync = shared.reader();
		search.watch("p1");
		sync.watch("p1");
		await sync.unchanged("p1");
		sync.mark("p1");
		search.stop("p1");
		expect(search.mark("p1")).toBe(false);
		expect(await sync.unchanged("p1")).toBe(true);
		await put("notes/b.md", "Money.");
		expect(await sync.unchanged("p1")).toBe(false);
	});

	test("the index and the hidden files at the top of the folder are no change", async () => {
		const sync = shared.reader();
		sync.watch("p1");
		await sync.unchanged("p1");
		sync.mark("p1");
		await put(".reconciled.json", "{}");
		await put("INDEX.md", "# Index");
		expect(await sync.unchanged("p1")).toBe(true);
	});
});

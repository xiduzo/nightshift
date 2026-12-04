import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ydoc, ydocUpdate } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { createSandbox, type Sandbox } from "../testing";
import {
	COMPACT_AFTER,
	documentRowDelete,
	documentRows,
	foldDocument,
	openPersistedDocument,
	type PersistedDocument,
} from "./ydoc";

let sandbox: Sandbox;
const opened: PersistedDocument[] = [];

beforeEach(async () => {
	sandbox = await createSandbox();
});

afterEach(async () => {
	await Promise.all(opened.splice(0).map((document) => document.close()));
	await sandbox.cleanup();
});

async function open(name = "flows-history:shop") {
	const document = await openPersistedDocument({
		db: sandbox.db,
		name,
		origin: Symbol("test"),
		label: "The test document",
	});
	opened.push(document);
	return document;
}

function shared(doc: Y.Doc) {
	return {
		revisions: doc.getArray("revisions").toJSON(),
		meta: doc.getMap("meta").toJSON(),
		text: doc.getText("text").toString(),
	};
}

async function edit(document: PersistedDocument, round: number) {
	await document.change(() => {
		document.doc.getArray("revisions").push([{ round }]);
		document.doc.getMap("meta").set("last", round);
		document.doc.getText("text").insert(0, `${round % 10}`);
	});
}

async function updateRows(name = "flows-history:shop") {
	return sandbox.db
		.select({ id: ydocUpdate.id, update: ydocUpdate.update })
		.from(ydocUpdate)
		.where(eq(ydocUpdate.name, name));
}

async function snapshot(name = "flows-history:shop") {
	const [row] = await sandbox.db
		.select({ state: ydoc.state })
		.from(ydoc)
		.where(eq(ydoc.name, name));
	return row ? new Uint8Array(row.state) : null;
}

function docOf(state: Uint8Array | null) {
	const doc = new Y.Doc();
	if (state) Y.applyUpdate(doc, state);
	return doc;
}

describe("a persisted document", () => {
	test("writes its first change as the whole document, then each change as one more row", async () => {
		const document = await open();
		await edit(document, 1);
		expect(await snapshot()).not.toBeNull();
		expect(await updateRows()).toHaveLength(0);
		for (let round = 2; round <= 6; round++) await edit(document, round);
		expect(await updateRows()).toHaveLength(5);
		expect(shared(docOf(await snapshot())).revisions).toHaveLength(1);
	});

	test("opens again as the same document, from the whole document and the rows after it", async () => {
		const document = await open();
		for (let round = 1; round <= 20; round++) await edit(document, round);
		const reopened = await openPersistedDocument({
			db: sandbox.db,
			name: document.name,
			origin: Symbol("again"),
			label: "The test document",
		});
		opened.push(reopened);
		expect(shared(reopened.doc)).toEqual(shared(document.doc));
		expect(
			shared(docOf(await documentRows(sandbox.db).fetch(document.name))),
		).toEqual(shared(document.doc));
	});

	test("folds its rows into the whole document when they reach the count bound, and stays the same document", async () => {
		const document = await open();
		const rounds = COMPACT_AFTER.updates + 10;
		for (let round = 1; round <= rounds; round++) await edit(document, round);
		const rows = await updateRows();
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.length).toBeLessThan(COMPACT_AFTER.updates);
		const whole = shared(docOf(await snapshot()));
		expect(whole.revisions).toHaveLength(rounds - rows.length);
		const reopened = await open();
		expect(shared(reopened.doc)).toEqual(shared(document.doc));
		expect(shared(reopened.doc).revisions).toHaveLength(rounds);
	});

	test("folds its rows into the whole document when their bytes reach the byte bound", async () => {
		const document = await open();
		await edit(document, 0);
		const big = "x".repeat(Math.ceil(COMPACT_AFTER.bytes / 4));
		const push = (round: number) =>
			document.change(() => {
				document.doc.getArray("revisions").push([{ round, big }]);
			});
		for (let round = 1; round <= 3; round++) await push(round);
		expect(await updateRows()).toHaveLength(3);
		await push(4);
		expect(await updateRows()).toHaveLength(0);
		expect(shared(docOf(await snapshot())).revisions).toHaveLength(5);
		expect(shared((await open()).doc)).toEqual(shared(document.doc));
	});

	test("loses nothing and repeats nothing when it stops between a row and the fold", async () => {
		const document = await open();
		for (let round = 1; round <= 30; round++) await edit(document, round);
		const before = shared(document.doc);
		const rows = await updateRows();
		await documentRows(sandbox.db).store(
			document.name,
			Y.encodeStateAsUpdate(document.doc),
		);
		await sandbox.db
			.insert(ydocUpdate)
			.values(rows.map((row) => ({ name: document.name, update: row.update })));
		const reopened = await open();
		expect(shared(reopened.doc)).toEqual(before);
		expect(shared(reopened.doc).revisions).toHaveLength(30);
		await edit(reopened, 31);
		expect(shared((await open()).doc).revisions).toHaveLength(31);
	});

	test("writes the changes that came while a write was busy as one row", async () => {
		const document = await open();
		await edit(document, 0);
		const writes = [1, 2, 3, 4].map((round) => edit(document, round));
		await Promise.all(writes);
		expect((await updateRows()).length).toBeLessThan(4);
		expect(shared((await open()).doc)).toEqual(shared(document.doc));
	});

	test("writes the whole document again when its row went while it was open", async () => {
		const document = await open();
		for (let round = 1; round <= 3; round++) await edit(document, round);
		await documentRowDelete(sandbox.db, document.name);
		await edit(document, 4);
		expect(await updateRows()).toHaveLength(0);
		expect(shared((await open()).doc)).toEqual(shared(document.doc));
	});

	test("opens a document stored as one whole row", async () => {
		const source = new Y.Doc();
		source.getArray("revisions").push([{ round: 1 }]);
		source.getMap("meta").set("last", 1);
		await sandbox.db.insert(ydoc).values({
			name: "flows-history:shop",
			state: Buffer.from(Y.encodeStateAsUpdate(source)),
		});
		const document = await open();
		expect(shared(document.doc)).toEqual(shared(source));
		await edit(document, 2);
		expect(await updateRows()).toHaveLength(1);
	});
});

describe("two openers of one document", () => {
	const rounds = (document: PersistedDocument) =>
		(document.doc.getArray("revisions").toJSON() as { round: number }[])
			.map((revision) => revision.round)
			.sort((a, b) => a - b);

	test("lose nothing when each appends and one folds", async () => {
		const a = await open();
		const b = await open();
		await edit(a, 1);
		await edit(b, 101);
		for (let round = 2; round <= 5; round++) {
			await edit(a, round);
			await edit(b, round + 100);
		}
		await foldDocument(sandbox.db, a.name);
		expect(await updateRows()).toHaveLength(0);
		await edit(b, 106);
		await edit(a, 6);
		const expected = [1, 2, 3, 4, 5, 6, 101, 102, 103, 104, 105, 106];
		expect(rounds(await open())).toEqual(expected);
		await foldDocument(sandbox.db, a.name);
		expect(rounds(await open())).toEqual(expected);
	});

	test("lose nothing when one folds at its bound after the other folded and appended", async () => {
		const a = await open();
		const b = await open();
		await edit(a, 0);
		for (let round = 1; round <= 5; round++) await edit(b, round + 1000);
		await foldDocument(sandbox.db, b.name);
		await edit(b, 1006);
		for (let round = 1; round <= COMPACT_AFTER.updates; round++) {
			await edit(a, round);
		}
		const expected = [
			...Array.from({ length: COMPACT_AFTER.updates + 1 }, (_, round) => round),
			1001,
			1002,
			1003,
			1004,
			1005,
			1006,
		];
		expect(await updateRows()).toHaveLength(0);
		expect(rounds(await open())).toEqual(expected);
	});

	test("lose nothing when folds and appends of both run at once", async () => {
		const a = await open();
		const b = await open();
		await edit(a, 0);
		const expected = [0];
		for (let round = 1; round <= 40; round++) {
			expected.push(round, round + 1000);
			await Promise.all([
				edit(a, round),
				foldDocument(sandbox.db, a.name),
				edit(b, round + 1000),
				foldDocument(sandbox.db, b.name),
			]);
		}
		expected.sort((x, y) => x - y);
		expect(rounds(await open())).toEqual(expected);
	});
});

describe("the rows of the documents", () => {
	test("sizes count the whole document and its rows", async () => {
		const document = await open("knowledge:shop");
		for (let round = 1; round <= 5; round++) await edit(document, round);
		const whole = (await snapshot("knowledge:shop"))?.length ?? 0;
		const rows = (await updateRows("knowledge:shop")).reduce(
			(sum, row) => sum + row.update.length,
			0,
		);
		expect(rows).toBeGreaterThan(0);
		expect(await documentRows(sandbox.db).sizes("knowledge:")).toEqual([
			{ name: "knowledge:shop", bytes: whole + rows },
		]);
	});

	test("store replaces the whole document and its rows", async () => {
		const document = await open();
		for (let round = 1; round <= 5; round++) await edit(document, round);
		const other = new Y.Doc();
		other.getMap("meta").set("last", "other");
		await documentRows(sandbox.db).store(
			document.name,
			Y.encodeStateAsUpdate(other),
		);
		expect(await updateRows()).toHaveLength(0);
		expect(
			shared(docOf(await documentRows(sandbox.db).fetch(document.name))),
		).toEqual(shared(other));
	});

	test("the delete of a document takes its rows with it", async () => {
		const document = await open();
		for (let round = 1; round <= 5; round++) await edit(document, round);
		await documentRowDelete(sandbox.db, document.name);
		expect(await snapshot()).toBeNull();
		expect(await updateRows()).toHaveLength(0);
		expect(await documentRows(sandbox.db).fetch(document.name)).toBeNull();
	});
});

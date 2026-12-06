import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { project, ydoc } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { createSandbox, type Sandbox, waitFor } from "../testing";
import { createFlowDocuments } from "./flow-documents";
import {
	createSyncedDocuments,
	documentKind,
	documentName,
	type SyncedDocuments,
} from "./synced-documents";

let sandbox: Sandbox;
let documents: SyncedDocuments;

beforeEach(async () => {
	sandbox = await createSandbox();
	documents = createSyncedDocuments({ db: sandbox.db });
	await sandbox.db.insert(project).values({
		id: "shop",
		spaceId: sandbox.spaceId,
		name: "Shop",
		createdAt: asDate(),
	});
});

afterEach(async () => {
	await documents.close();
	await sandbox.cleanup();
});

describe("the name of a document", () => {
	test("says its kind and its id, and is made back from them", () => {
		for (const [name, kind, id] of [
			["device:laptop", "device", "laptop"],
			["device-copy:laptop", "device-copy", "laptop"],
			["space:team", "space", "team"],
			["flows:shop", "flows", "shop"],
			["flows-history:shop", "flows-history", "shop"],
			["knowledge:shop", "knowledge", "shop"],
		] as const) {
			expect(documentKind(name)).toEqual({ kind, id });
			expect(documentName(kind, id)).toBe(name);
		}
		for (const name of ["flows:", "notes:shop", "devices:x", ""]) {
			expect(documentKind(name)).toBeNull();
		}
	});
});

describe("synced documents", () => {
	test("open opens a document once, and refuses a name of no kind", async () => {
		const first = await documents.open("knowledge:shop");
		expect(await documents.open("knowledge:shop")).toBe(first);
		await expect(documents.open("notes:shop")).rejects.toThrow();
	});

	test("find opens the documents of a Project or a Space the Replica has, and no others", async () => {
		for (const name of [
			"flows:shop",
			"flows-history:shop",
			"knowledge:shop",
			`space:${sandbox.spaceId}`,
		]) {
			expect((await documents.find(name))?.name).toBe(name);
		}
		for (const name of [
			"flows:elsewhere",
			"space:elsewhere",
			"device-copy:laptop",
			"device:laptop",
			"notes:shop",
		]) {
			expect(await documents.find(name)).toBeNull();
		}
		const own = await documents.open("device:laptop");
		expect(await documents.find("device:laptop")).toBe(own);
	});

	test("documentOf names the Device of a Device document, and the Space of the others", async () => {
		expect(await documents.documentOf("device:laptop")).toEqual({
			kind: "device",
			deviceId: "laptop",
		});
		expect(await documents.documentOf(`space:${sandbox.spaceId}`)).toEqual({
			kind: "space",
			spaceId: sandbox.spaceId,
		});
		for (const [name, kind] of [
			["flows:shop", "flows"],
			["flows-history:shop", "flows"],
			["knowledge:shop", "knowledge"],
		] as const) {
			expect(await documents.documentOf(name)).toEqual({
				kind,
				spaceId: sandbox.spaceId,
			});
		}
		for (const name of ["flows:elsewhere", "device-copy:laptop", "x:y"]) {
			expect(await documents.documentOf(name)).toBeNull();
		}
	});

	test("ofSpace gives the Space document, the documents of each of its Projects, and a flow history only while it is open", async () => {
		const names = async () =>
			(await documents.ofSpace(sandbox.spaceId)).map((d) => d.name);
		expect(await names()).toEqual([
			`space:${sandbox.spaceId}`,
			"flows:shop",
			"knowledge:shop",
		]);
		await documents.open("flows-history:shop");
		expect(await names()).toEqual([
			`space:${sandbox.spaceId}`,
			"flows:shop",
			"knowledge:shop",
			"flows-history:shop",
		]);
		expect(await documents.onDemandOf(sandbox.spaceId)).toEqual([
			"flows-history:shop",
		]);
	});

	test("a write tells the one stored hook, and a later hook replaces it", async () => {
		const seen: string[] = [];
		const documents = createSyncedDocuments({
			db: sandbox.db,
			onStored: (document) => {
				seen.push(`first ${document.name}`);
			},
		});
		documents.watchStored((document) => {
			seen.push(`next ${document.name}`);
		});
		const document = await documents.open("knowledge:shop");
		expect(seen).toEqual([]);
		await document.change(() => document.doc.getMap("files").set("a", 1));
		expect(seen).toEqual(["next knowledge:shop"]);
		await documents.close();
	});

	test("a view handles its kind: once when a document opens, and after each write", async () => {
		const seen: string[] = [];
		documents.handle("knowledge", {
			async opened(document) {
				seen.push(`opened ${document.name}`);
			},
			async stored(document) {
				seen.push(`stored ${document.name}`);
			},
		});
		const document = await documents.open("knowledge:shop");
		await documents.open("knowledge:shop");
		await document.change(() => document.doc.getMap("files").set("a", 1));
		await documents.open("flows:shop");
		expect(seen).toEqual(["opened knowledge:shop", "stored knowledge:shop"]);
	});

	test("remove closes a document and deletes it from the Replica", async () => {
		const document = await documents.open("device-copy:laptop");
		await document.change(() => document.doc.getMap("facts").set("a", 1));
		const stored = async () =>
			(
				await sandbox.db
					.select()
					.from(ydoc)
					.where(eq(ydoc.name, "device-copy:laptop"))
			).length;
		expect(await stored()).toBe(1);
		await documents.remove("device-copy:laptop");
		expect(await stored()).toBe(0);
		const again = await documents.open("device-copy:laptop");
		expect(again).not.toBe(document);
		expect(again.doc.getMap("facts").size).toBe(0);
	});
});

describe("a flow history opens on demand", () => {
	let quick: SyncedDocuments;
	const historyOf = async (synced: SyncedDocuments) =>
		(await synced.ofSpace(sandbox.spaceId)).find(
			(document) => document.name === "flows-history:shop",
		) ?? null;
	const revisions = (document: { doc: Y.Doc }) =>
		document.doc.getArray<string>("flow").toArray();

	beforeEach(() => {
		quick = createSyncedDocuments({ db: sandbox.db, idleMs: 20 });
	});

	afterEach(async () => {
		await quick.close();
	});

	test("a start leaves it closed, and a save of a flow opens it", async () => {
		await quick.openAll();
		expect(await historyOf(quick)).toBeNull();
		await createFlowDocuments({ db: sandbox.db, documents: quick }).withHistory(
			"shop",
			async (document) => {
				await document.history.change(() =>
					document.history.doc.getArray("flow").push(["one"]),
				);
			},
		);
		expect((await historyOf(quick))?.name).toBe("flows-history:shop");
	});

	test("it closes when no one has used it for the idle time, and opens again with the same content", async () => {
		const held = await quick.hold("flows-history:shop");
		await held.document.change(() =>
			held.document.doc.getArray("flow").push(["one", "two"]),
		);
		await Bun.sleep(60);
		expect(await historyOf(quick)).toBe(held.document);
		held.release();
		await waitFor(async () => (await historyOf(quick)) === null, {
			label: "the idle close",
		});
		const again = await quick.open("flows-history:shop");
		expect(again).not.toBe(held.document);
		expect(revisions(again)).toEqual(["one", "two"]);
	});

	test("a write still on its way when it closes is in the document that opens next", async () => {
		const stored = await quick.open("flows-history:shop");
		await stored.change(() => stored.doc.getArray("flow").push(["first"]));
		await quick.close();
		const slow = new Proxy(sandbox.db, {
			get(target, key, receiver) {
				if (key !== "insert") return Reflect.get(target, key, receiver);
				return (table: Parameters<typeof target.insert>[0]) => ({
					values: (values: never) => ({
						returning: async (fields: never) => {
							await Bun.sleep(80);
							return target.insert(table).values(values).returning(fields);
						},
					}),
				});
			},
		});
		quick = createSyncedDocuments({ db: slow, idleMs: 5 });
		const first = await quick.open("flows-history:shop");
		void first.change(() => first.doc.getArray("flow").push(["second"]));
		await waitFor(async () => (await historyOf(quick)) === null, {
			label: "the idle close",
		});
		const again = await quick.open("flows-history:shop");
		expect(revisions(again)).toEqual(["first", "second"]);
	});

	test("it stays open while a peer has not received a change made here", async () => {
		const unsent = new Set<string>();
		const changed: string[] = [];
		quick.shareOnDemand({
			changed: (name) => changed.push(name),
			unsent: async (name) => unsent.has(name),
		});
		const document = await quick.open("flows-history:shop");
		unsent.add(document.name);
		await document.change(() => document.doc.getArray("flow").push(["one"]));
		await Bun.sleep(80);
		expect(await historyOf(quick)).toBe(document);
		unsent.delete(document.name);
		await waitFor(async () => (await historyOf(quick)) === null, {
			label: "the close after the peer has the change",
		});
		expect(changed).toEqual(["flows-history:shop", "flows-history:shop"]);
	});

	test("a change of the flow document from a peer opens its history, so that the history comes along", async () => {
		const flows = await quick.open("flows:shop");
		expect(await historyOf(quick)).toBeNull();
		const peer = new Y.Doc();
		peer.getMap("flows").set("build", 1);
		Y.applyUpdate(flows.doc, Y.encodeStateAsUpdate(peer), "peer");
		await waitFor(async () => (await historyOf(quick)) !== null, {
			label: "the history open",
		});
		await quick.close();
		quick = createSyncedDocuments({ db: sandbox.db, idleMs: 20 });
		const local = await quick.open("flows:shop");
		await local.change(() => local.doc.getMap("flows").set("own", 1));
		await Bun.sleep(30);
		expect(await historyOf(quick)).toBeNull();
	});
});

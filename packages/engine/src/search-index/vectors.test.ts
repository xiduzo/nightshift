import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { Document } from "@langchain/core/documents";
import { SynonymEmbeddings } from "../testing/embeddings";
import { createSearchTables } from "./tables";
import { BunSqliteRecordManager, BunSqliteVectorStore } from "./vectors";

const open = () => {
	const db = new Database(":memory:");
	createSearchTables(db);
	return db;
};

describe("the record manager", () => {
	test("its clock strictly increases, also within one millisecond and after a restart", async () => {
		const db = open();
		const records = new BunSqliteRecordManager(db, "knowledge:p1");
		const times: number[] = [];
		for (let i = 0; i < 50; i++) times.push(await records.getTime());
		for (let i = 1; i < times.length; i++) {
			expect(times[i] as number).toBeGreaterThan(times[i - 1] as number);
		}
		await records.update(["a"], {});
		const last = await records.getTime();
		const again = new BunSqliteRecordManager(db, "knowledge:p1");
		expect(await again.getTime()).toBeGreaterThan(last - 1e-3);
	});

	test("updates, lists by time and group, and deletes keys, per namespace", async () => {
		const db = open();
		const records = new BunSqliteRecordManager(db, "knowledge:p1");
		const other = new BunSqliteRecordManager(db, "knowledge:p2");
		await records.update(["a", "b"], { groupIds: ["x.md", "y.md"] });
		const middle = await records.getTime();
		await records.update(["c"], { groupIds: ["x.md"] });
		await other.update(["a"], { groupIds: ["x.md"] });

		expect(await records.exists(["a", "c", "z"])).toEqual([true, true, false]);
		expect((await records.listKeys()).sort()).toEqual(["a", "b", "c"]);
		expect((await records.listKeys({ before: middle })).sort()).toEqual([
			"a",
			"b",
		]);
		expect(await records.listKeys({ after: middle })).toEqual(["c"]);
		expect((await records.listKeys({ groupIds: ["x.md"] })).sort()).toEqual([
			"a",
			"c",
		]);
		expect(await records.listKeys({ limit: 1 })).toHaveLength(1);

		await records.update(["a"], {});
		expect((await records.listKeys({ groupIds: ["x.md"] })).sort()).toEqual([
			"a",
			"c",
		]);

		await records.deleteKeys(["a", "b"]);
		expect(await records.listKeys()).toEqual(["c"]);
		expect(await other.listKeys()).toEqual(["a"]);
	});

	test("refuses group ids that do not match the keys", async () => {
		const records = new BunSqliteRecordManager(open(), "knowledge:p1");
		await expect(
			records.update(["a", "b"], { groupIds: ["x"] }),
		).rejects.toThrow();
	});
});

describe("the vector store", () => {
	test("keeps the ids it gets, finds the closest first, and deletes by id, per project", async () => {
		const db = open();
		const embeddings = new SynonymEmbeddings();
		const store = new BunSqliteVectorStore(embeddings, db, "p1");
		const other = new BunSqliteVectorStore(embeddings, db, "p2");
		await store.addDocuments(
			[
				new Document({
					pageContent: "We ship on Fridays",
					metadata: { path: "a.md" },
				}),
				new Document({
					pageContent: "The kitten sleeps",
					metadata: { path: "b.md" },
				}),
				new Document({
					pageContent: "What a car costs",
					metadata: { path: "c.md" },
				}),
			],
			{ ids: ["one", "two", "three"] },
		);
		await other.addDocuments(
			[new Document({ pageContent: "A feline", metadata: { path: "z.md" } })],
			{ ids: ["one"] },
		);
		expect(store.count()).toBe(3);

		const found = await store.similaritySearchWithScore("release day", 2);
		expect(found.map(([doc]) => doc.id)).toEqual(["one", expect.any(String)]);
		expect(found[0]?.[0].metadata).toEqual({ path: "a.md" });
		expect(found[0]?.[1]).toBeGreaterThan(found[1]?.[1] ?? 1);

		const cat = await store.similaritySearchWithScore("cat", 1);
		expect(cat[0]?.[0].pageContent).toBe("The kitten sleeps");

		await store.delete({ ids: ["two"] });
		expect(store.count()).toBe(2);
		const after = await store.similaritySearchWithScore("cat", 3);
		expect(after.map(([doc]) => doc.id)).not.toContain("two");
		expect(other.count()).toBe(1);
	});

	test("after adds, replacements and deletes it answers as a store that reads every row again, ties by id", async () => {
		const db = open();
		const embeddings = new SynonymEmbeddings();
		const store = new BunSqliteVectorStore(embeddings, db, "p1");
		const doc = (id: number) =>
			new Document({
				pageContent: `text ${id}`,
				metadata: { path: `${id % 3 === 0 ? "kept" : "other"}/${id}.md` },
			});
		const vector = (id: number) => [(id * 7) % 5, (id * 3) % 4, id % 2, 1, 0.5];
		const ids = Array.from({ length: 40 }, (_, i) => i);
		await store.addVectors(ids.map(vector), ids.map(doc), {
			ids: ids.map((id) => `id-${id}`),
		});
		const query = [1, 1, 0, 1, 0];
		await store.similaritySearchVectorWithScore(query, 1);
		await store.addVectors(
			[vector(1), [9, 0, 0, 0, 0], [0, 0, 9, 0, 0]],
			[doc(1), doc(41), doc(5)],
			{ ids: ["id-41", "id-5", "id-50"] },
		);
		await store.delete({ ids: ["id-7", "id-8", "id-39", "id-none"] });

		const fresh = new BunSqliteVectorStore(embeddings, db, "p1");
		const answer = async (of: BunSqliteVectorStore, filter?: boolean) =>
			(
				await of.similaritySearchVectorWithScore(
					query,
					12,
					filter
						? (d) => String(d.metadata.path).startsWith("kept/")
						: undefined,
				)
			).map(([d, score]) => [d.id, d.pageContent, d.metadata.path, score]);
		const all = await answer(fresh);
		expect(await answer(store)).toEqual(all);
		expect(await answer(store, true)).toEqual(await answer(fresh, true));
		expect(all).toHaveLength(12);
		const scores = all.map((row) => row[3] as number);
		expect(scores).toEqual([...scores].sort((a, b) => b - a));
		const ties = all
			.filter((row) => row[3] === all[1]?.[3])
			.map((row) => row[0]);
		expect(ties).toEqual([...ties].sort());
		expect(all.map((row) => row[0])).not.toContain("id-7");
		expect(store.count()).toBe(39);
	});

	test("adds and deletes made while it reads its vectors count, as in a store that reads them after", async () => {
		const db = open();
		const store = new BunSqliteVectorStore(new SynonymEmbeddings(), db, "p1");
		const doc = (id: number) =>
			new Document({
				pageContent: `text ${id}`,
				metadata: { path: `${id}.md` },
			});
		const vector = (id: number) => [id % 7, id % 5, id % 3, 1];
		const ids = Array.from({ length: 4_500 }, (_, i) => i);
		await store.addVectors(ids.map(vector), ids.map(doc), {
			ids: ids.map((id) => `id-${id}`),
		});
		const reading = new BunSqliteVectorStore(new SynonymEmbeddings(), db, "p1");
		const warming = reading.warm();
		await reading.addVectors([[0, 0, 0.5, 9]], [doc(9_000)], {
			ids: ["id-new"],
		});
		await reading.addVectors([[6, 0, 0, 0]], [doc(1)], { ids: ["id-1"] });
		await reading.delete({ ids: ["id-0", "id-4400"] });
		await warming;

		const fresh = new BunSqliteVectorStore(new SynonymEmbeddings(), db, "p1");
		const answer = async (of: BunSqliteVectorStore, query: number[]) =>
			(await of.similaritySearchVectorWithScore(query, 30)).map(
				([d, score]) => [d.id, d.pageContent, score],
			);
		for (const query of [
			[0, 0, 0, 1],
			[1, 0, 0, 0],
			[0, 1, 1, 0],
			[0, 0, 0.5, 9],
		]) {
			expect(await answer(reading, query)).toEqual(await answer(fresh, query));
		}
		expect((await answer(reading, [0, 0, 0.5, 9]))[0]?.[0]).toBe("id-new");
		expect(reading.count()).toBe(4_499);
		expect(fresh.count()).toBe(4_499);
	});
});

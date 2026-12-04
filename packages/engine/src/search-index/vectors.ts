import type { Database } from "bun:sqlite";
import { Document, type DocumentInterface } from "@langchain/core/documents";
import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import type {
	ListKeyOptions,
	RecordManagerInterface,
	UpdateOptions,
} from "@langchain/core/indexing";
import { VectorStore } from "@langchain/core/vectorstores";
import { now as timeNow } from "@nightshift/time";
import { VectorMatrix } from "./matrix";

export class BunSqliteRecordManager implements RecordManagerInterface {
	lc_namespace = ["nightshift", "knowledge", "recordmanagers"];
	private last: number | null = null;

	constructor(
		private readonly db: Database,
		private readonly namespace: string,
	) {}

	async createSchema(): Promise<void> {}

	async getTime(): Promise<number> {
		if (this.last === null) {
			const row = this.db
				.query<{ at: number | null }, [string]>(
					"SELECT max(updated_at) AS at FROM records WHERE namespace = ?",
				)
				.get(this.namespace);
			this.last = row?.at ?? 0;
		}
		this.last = Math.max(timeNow() / 1000, this.last + 1e-6);
		return this.last;
	}

	async update(keys: string[], options: UpdateOptions = {}): Promise<void> {
		const { groupIds, timeAtLeast } = options;
		if (groupIds && groupIds.length !== keys.length) {
			throw new Error("Each key needs its group id.");
		}
		const now = await this.getTime();
		if (timeAtLeast !== undefined && now < timeAtLeast) {
			throw new Error(`The clock went back: ${now} < ${timeAtLeast}.`);
		}
		const put = this.db.prepare(
			"INSERT INTO records (namespace, key, updated_at, group_id) VALUES (?, ?, ?, ?) ON CONFLICT (namespace, key) DO UPDATE SET updated_at = excluded.updated_at, group_id = coalesce(excluded.group_id, records.group_id)",
		);
		this.db.transaction(() => {
			for (const [i, key] of keys.entries()) {
				put.run(this.namespace, key, now, groupIds?.[i] ?? null);
			}
		})();
	}

	async exists(keys: string[]): Promise<boolean[]> {
		const has = this.db.prepare<{ one: number }, [string, string]>(
			"SELECT 1 AS one FROM records WHERE namespace = ? AND key = ?",
		);
		return keys.map((key) => has.get(this.namespace, key) !== null);
	}

	async listKeys(options: ListKeyOptions = {}): Promise<string[]> {
		let sql = "SELECT key FROM records WHERE namespace = ?";
		const args: (string | number)[] = [this.namespace];
		if (options.before !== undefined) {
			sql += " AND updated_at < ?";
			args.push(options.before);
		}
		if (options.after !== undefined) {
			sql += " AND updated_at > ?";
			args.push(options.after);
		}
		if (options.groupIds) {
			const groups = options.groupIds.filter(
				(group): group is string => group !== null,
			);
			const nulls = groups.length < options.groupIds.length;
			const any = groups.map(() => "?").join(", ");
			const parts = [
				...(groups.length > 0 ? [`group_id IN (${any})`] : []),
				...(nulls ? ["group_id IS NULL"] : []),
			];
			sql += parts.length > 0 ? ` AND (${parts.join(" OR ")})` : " AND 0";
			args.push(...groups);
		}
		if (options.limit !== undefined) {
			sql += " LIMIT ?";
			args.push(options.limit);
		}
		return this.db
			.query<{ key: string }, (string | number)[]>(sql)
			.all(...args)
			.map((row) => row.key);
	}

	async deleteKeys(keys: string[]): Promise<void> {
		const drop = this.db.prepare(
			"DELETE FROM records WHERE namespace = ? AND key = ?",
		);
		this.db.transaction(() => {
			for (const key of keys) drop.run(this.namespace, key);
		})();
	}
}

export class BunSqliteVectorStore extends VectorStore {
	declare FilterType: (doc: DocumentInterface) => boolean;
	private matrix: VectorMatrix | null = null;

	constructor(
		embeddings: EmbeddingsInterface,
		private readonly db: Database,
		private readonly projectId: string,
	) {
		super(embeddings, {});
	}

	_vectorstoreType(): string {
		return "nightshift-bun-sqlite";
	}

	async addDocuments(
		documents: DocumentInterface[],
		options?: { ids?: string[] },
	): Promise<string[]> {
		const vectors = await this.embeddings.embedDocuments(
			documents.map((document) => document.pageContent),
		);
		return this.addVectors(vectors, documents, options);
	}

	async addVectors(
		vectors: number[][],
		documents: DocumentInterface[],
		options?: { ids?: string[] },
	): Promise<string[]> {
		const ids = documents.map(
			(document, i) => options?.ids?.[i] ?? document.id ?? crypto.randomUUID(),
		);
		const put = this.db.prepare(
			"INSERT OR REPLACE INTO vectors (project_id, id, text, metadata, vec) VALUES (?, ?, ?, ?, ?)",
		);
		const rows = documents.map((document, i) => {
			const vector = vectors[i];
			if (!vector) throw new Error("Each document needs its vector.");
			return {
				id: ids[i] as string,
				text: document.pageContent,
				metadata: JSON.stringify(document.metadata ?? {}),
				vec: new Float32Array(vector),
			};
		});
		this.db.transaction(() => {
			for (const row of rows) {
				put.run(
					this.projectId,
					row.id,
					row.text,
					row.metadata,
					new Uint8Array(row.vec.buffer),
				);
			}
		})();
		const { matrix } = this;
		if (matrix && rows.every((row) => row.vec.length === matrix.dim)) {
			for (const { vec, ...row } of rows) matrix.put(row, vec);
		} else {
			this.matrix = null;
		}
		return ids;
	}

	async delete(params?: { ids?: string[] }): Promise<void> {
		const ids = params?.ids ?? [];
		const drop = this.db.prepare(
			"DELETE FROM vectors WHERE project_id = ? AND id = ?",
		);
		this.db.transaction(() => {
			for (const id of ids) drop.run(this.projectId, id);
		})();
		for (const id of ids) this.matrix?.remove(id);
	}

	count(): number {
		return (
			this.db
				.query<{ n: number }, [string]>(
					"SELECT count(*) AS n FROM vectors WHERE project_id = ?",
				)
				.get(this.projectId)?.n ?? 0
		);
	}

	private load(): VectorMatrix {
		if (this.matrix) return this.matrix;
		const rows = this.db
			.query<
				{ id: string; text: string; metadata: string; vec: Uint8Array },
				[string]
			>(
				"SELECT id, text, metadata, vec FROM vectors WHERE project_id = ? ORDER BY id",
			)
			.all(this.projectId);
		const dim = rows[0] ? rows[0].vec.byteLength / 4 : 0;
		const matrix = new VectorMatrix(dim, rows.length);
		for (const { vec, ...row } of rows) {
			if (vec.byteLength !== dim * 4) continue;
			matrix.put(row, new Float32Array(vec.slice().buffer));
		}
		this.matrix = matrix;
		return matrix;
	}

	async similaritySearchVectorWithScore(
		query: number[],
		k: number,
		filter?: this["FilterType"],
	): Promise<[DocumentInterface, number][]> {
		const matrix = this.load();
		if (matrix.size === 0 || query.length !== matrix.dim) return [];
		const documentAt = (i: number) => {
			const row = matrix.row(i);
			return new Document({
				id: row.id,
				pageContent: row.text,
				metadata: JSON.parse(row.metadata) as Record<string, unknown>,
			});
		};
		return matrix
			.nearest(query, k, filter ? (i) => filter(documentAt(i)) : undefined)
			.map(({ row, score }) => [documentAt(row), score]);
	}
}

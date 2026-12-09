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

const SLICE_ROWS = 2_000;
const LOAD_TRIES = 3;

type Loading = { matrix: VectorMatrix | null; changed: boolean };

const textHash = (text: string) =>
	new Bun.CryptoHasher("sha256").update(text).digest("hex");

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

export class BunSqliteVectorStore extends VectorStore {
	declare FilterType: (doc: DocumentInterface) => boolean;
	private matrix: VectorMatrix | null = null;
	private loading: { state: Loading; done: Promise<VectorMatrix> } | null =
		null;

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
		const known = this.db.prepare<{ vec: Uint8Array }, [string, string]>(
			"SELECT v.vec FROM vector_texts t JOIN vectors v ON v.project_id = t.project_id AND v.id = t.id WHERE t.project_id = ? AND t.hash = ? LIMIT 1",
		);
		const vectors = documents.map((document) => {
			const row = known.get(this.projectId, textHash(document.pageContent));
			return row ? Array.from(new Float32Array(row.vec.slice().buffer)) : null;
		});
		const missing = documents.filter((_, i) => vectors[i] === null);
		const made = await this.embeddings.embedDocuments(
			missing.map((document) => document.pageContent),
		);
		let next = 0;
		return this.addVectors(
			vectors.map((vector) => vector ?? (made[next++] as number[])),
			documents,
			options,
		);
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
		const putHash = this.db.prepare(
			"INSERT OR REPLACE INTO vector_texts (project_id, id, hash) VALUES (?, ?, ?)",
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
				putHash.run(this.projectId, row.id, textHash(row.text));
			}
		})();
		this.change((matrix) => {
			if (!rows.every((row) => row.vec.length === matrix.dim)) return false;
			for (const { id, metadata, vec } of rows)
				matrix.put({ id, metadata }, vec);
			return true;
		});
		return ids;
	}

	async delete(params?: { ids?: string[] }): Promise<void> {
		const ids = params?.ids ?? [];
		const drop = this.db.prepare(
			"DELETE FROM vectors WHERE project_id = ? AND id = ?",
		);
		const dropHash = this.db.prepare(
			"DELETE FROM vector_texts WHERE project_id = ? AND id = ?",
		);
		this.db.transaction(() => {
			for (const id of ids) {
				drop.run(this.projectId, id);
				dropHash.run(this.projectId, id);
			}
		})();
		this.change((matrix) => {
			for (const id of ids) matrix.remove(id);
			return true;
		});
	}

	count(): number {
		if (this.matrix) return this.matrix.size;
		return (
			this.db
				.query<{ n: number }, [string]>(
					"SELECT count(*) AS n FROM vectors WHERE project_id = ?",
				)
				.get(this.projectId)?.n ?? 0
		);
	}

	async warm(): Promise<void> {
		await this.loaded();
	}

	private change(apply: (matrix: VectorMatrix) => boolean): void {
		if (this.matrix && !apply(this.matrix)) this.matrix = null;
		const state = this.loading?.state;
		if (state?.matrix && !apply(state.matrix)) state.changed = true;
	}

	private loaded(): Promise<VectorMatrix> {
		if (this.matrix) return Promise.resolve(this.matrix);
		if (this.loading) return this.loading.done;
		const state: Loading = { matrix: null, changed: false };
		const done = this.read(state).then(
			(matrix) => {
				if (this.loading?.state === state) {
					this.loading = null;
					this.matrix = matrix;
				}
				return matrix;
			},
			(error: unknown) => {
				if (this.loading?.state === state) this.loading = null;
				throw error;
			},
		);
		this.loading = { state, done };
		return done;
	}

	private async read(state: Loading): Promise<VectorMatrix> {
		for (let tries = 0; tries < LOAD_TRIES; tries++) {
			const matrix = this.start();
			state.matrix = matrix;
			state.changed = false;
			let after = 0;
			for (;;) {
				const rows = this.db
					.query<
						{ at: number; id: string; metadata: string; vec: Uint8Array },
						[string, number, number]
					>(
						"SELECT rowid AS at, id, metadata, vec FROM vectors NOT INDEXED WHERE project_id = ? AND rowid > ? ORDER BY rowid LIMIT ?",
					)
					.all(this.projectId, after, SLICE_ROWS);
				for (const { at, vec, ...row } of rows) {
					after = at;
					if (vec.byteLength === matrix.dim * 4) matrix.putBytes(row, vec);
				}
				if (rows.length < SLICE_ROWS) break;
				await nextTurn();
			}
			if (!state.changed) return matrix;
		}
		throw new Error("The vectors changed while they were read.");
	}

	private start(): VectorMatrix {
		const first = this.db
			.query<{ bytes: number; n: number }, [string, string]>(
				"SELECT (SELECT length(vec) FROM vectors WHERE project_id = ? LIMIT 1) AS bytes, count(*) AS n FROM vectors WHERE project_id = ?",
			)
			.get(this.projectId, this.projectId);
		return new VectorMatrix((first?.bytes ?? 0) / 4, first?.n ?? 0);
	}

	async similaritySearchVectorWithScore(
		query: number[],
		k: number,
		filter?: this["FilterType"],
	): Promise<[DocumentInterface, number][]> {
		const matrix = await this.loaded();
		if (matrix.size === 0 || query.length !== matrix.dim) return [];
		const documentAt = (i: number, pageContent = "") => {
			const row = matrix.row(i);
			return new Document({
				id: row.id,
				pageContent,
				metadata: JSON.parse(row.metadata) as Record<string, unknown>,
			});
		};
		const found = matrix.nearest(
			query,
			k,
			filter ? (i) => filter(documentAt(i)) : undefined,
		);
		const text = this.db.prepare<{ text: string }, [string, string]>(
			"SELECT text FROM vectors WHERE project_id = ? AND id = ?",
		);
		return found.map(({ row, score }) => [
			documentAt(row, text.get(this.projectId, matrix.row(row).id)?.text ?? ""),
			score,
		]);
	}
}

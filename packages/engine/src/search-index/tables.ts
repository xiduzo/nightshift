import type { Database } from "bun:sqlite";

export const SCHEMA_VERSION = 8;
export const VERSION_WITHOUT_OWNERS = 7;
export const TABLES = [
	"files",
	"owners",
	"texts_words",
	"texts",
	"sections",
	"meta",
	"records",
	"vectors",
	"vector_texts",
	"note_vectors",
	"vector_files",
];
export const VECTOR_TABLES = [
	"records",
	"vectors",
	"vector_texts",
	"note_vectors",
	"vector_files",
];

const TOKENIZE = "tokenize = 'porter unicode61 remove_diacritics 2'";

export function createSearchTables(db: Database): void {
	db.run(
		"CREATE TABLE IF NOT EXISTS files (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL, changed_at REAL NOT NULL, sha256 TEXT NOT NULL, title TEXT NOT NULL, sketch BLOB NOT NULL, UNIQUE (project_id, path))",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS sections (id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, ord INTEGER NOT NULL, section_id TEXT NOT NULL, heading TEXT, heading_path TEXT NOT NULL, line INTEGER NOT NULL, page INTEGER, text TEXT NOT NULL)",
	);
	db.run("CREATE INDEX IF NOT EXISTS sections_file ON sections (file_id, ord)");
	db.run(
		"CREATE INDEX IF NOT EXISTS sections_id ON sections (file_id, section_id, ord)",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS owners (id INTEGER PRIMARY KEY, project_id TEXT NOT NULL, file_id INTEGER NOT NULL)",
	);
	db.run(
		`CREATE VIRTUAL TABLE IF NOT EXISTS texts USING fts5(path, title, heading, body, ${TOKENIZE}, prefix = '2 3')`,
	);
	db.run(
		"CREATE VIRTUAL TABLE IF NOT EXISTS texts_words USING fts5vocab(texts, row)",
	);
	db.run(
		`CREATE VIRTUAL TABLE IF NOT EXISTS temp.query_words USING fts5(body, ${TOKENIZE})`,
	);
	db.run(
		"CREATE VIRTUAL TABLE IF NOT EXISTS temp.query_tokens USING fts5vocab(temp, query_words, instance)",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS records (namespace TEXT NOT NULL, key TEXT NOT NULL, updated_at REAL NOT NULL, group_id TEXT, PRIMARY KEY (namespace, key))",
	);
	db.run(
		"CREATE INDEX IF NOT EXISTS records_time ON records (namespace, updated_at)",
	);
	db.run(
		"CREATE INDEX IF NOT EXISTS records_group ON records (namespace, group_id)",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS vectors (project_id TEXT NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL, metadata TEXT NOT NULL, vec BLOB NOT NULL, PRIMARY KEY (project_id, id))",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS vector_texts (project_id TEXT NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (project_id, id))",
	);
	db.run(
		"CREATE INDEX IF NOT EXISTS vector_texts_hash ON vector_texts (project_id, hash)",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS note_vectors (project_id TEXT NOT NULL, hash TEXT NOT NULL, vec BLOB NOT NULL, PRIMARY KEY (project_id, hash))",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS vector_files (project_id TEXT NOT NULL, path TEXT NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY (project_id, path))",
	);
	db.run(
		"CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
	);
}

export function fillOwners(db: Database): number {
	return db.transaction(() => {
		db.run("DELETE FROM owners");
		const { changes } = db.run(
			"INSERT INTO owners (id, project_id, file_id) SELECT s.id, f.project_id, s.file_id FROM sections s JOIN files f ON f.id = s.file_id",
		);
		return changes;
	})();
}

export function folderClause(folders: readonly string[]): {
	sql: string;
	params: string[];
} {
	if (folders.length === 0) return { sql: "0", params: [] };
	return {
		sql: folders.map(() => "f.path = ? OR instr(f.path, ?) = 1").join(" OR "),
		params: folders.flatMap((folder) => [folder, `${folder}/`]),
	};
}

export function modelOfVectors(sqlite: Database): string | undefined {
	return sqlite
		.query<{ value: string }, []>("SELECT value FROM meta WHERE key = 'model'")
		.get()?.value;
}

import type { Database } from "bun:sqlite";

const LAST_CHAR = "\u{10FFFF}";

export function wordShares(
	sqlite: Database,
	words: readonly { text: string; prefix: boolean }[],
): number[] {
	const sections =
		sqlite.query<{ n: number }, []>("SELECT count(*) AS n FROM sections").get()
			?.n ?? 0;
	if (sections === 0) return words.map(() => 0);
	sqlite.run("DELETE FROM temp.query_words");
	const add = sqlite.query<unknown, [number, string]>(
		"INSERT INTO temp.query_words (rowid, body) VALUES (?, ?)",
	);
	for (const [at, word] of words.entries()) add.run(at, word.text);
	const tokens = sqlite
		.query<{ at: number; term: string }, []>(
			"SELECT doc AS at, term FROM temp.query_tokens ORDER BY doc, offset",
		)
		.all();
	const exact = sqlite.query<{ n: number }, [string]>(
		"SELECT doc AS n FROM texts_words WHERE term = ?",
	);
	const starting = sqlite.query<{ n: number }, [string, string]>(
		"SELECT coalesce(sum(doc), 0) AS n FROM texts_words WHERE term >= ? AND term < ?",
	);
	const rows = words.map(() => Number.POSITIVE_INFINITY);
	for (const [index, { at, term }] of tokens.entries()) {
		const last = tokens[index + 1]?.at !== at;
		const n =
			last && words[at]?.prefix
				? (starting.get(term, `${term}${LAST_CHAR}`)?.n ?? 0)
				: (exact.get(term)?.n ?? 0);
		rows[at] = Math.min(rows[at] ?? n, n);
	}
	return rows.map((n) => (Number.isFinite(n) ? Math.min(1, n / sections) : 0));
}

import type { Database } from "bun:sqlite";

export type SectionToEmbed = {
	path: string;
	title: string;
	heading_path: string;
	text: string;
	section_id: string;
};

export type EmbeddedFile = { path: string; sha256: string };

export type SectionsToEmbed = {
	whole: boolean;
	files: EmbeddedFile[];
	gone: string[];
	sections: SectionToEmbed[];
	round: number;
};

const BEHIND = `FROM files f LEFT JOIN vector_files v ON v.project_id = f.project_id AND v.path = f.path
	WHERE f.project_id = ? AND (v.sha256 IS NULL OR v.sha256 != f.sha256 OR f.sha256 = '')`;

export function sectionsToEmbed(
	sqlite: Database,
	projectId: string,
	round: number,
): SectionsToEmbed {
	const whole =
		sqlite
			.query<{ one: number }, [string]>(
				"SELECT 1 AS one FROM vector_files WHERE project_id = ? LIMIT 1",
			)
			.get(projectId) === null;
	const files = sqlite
		.query<EmbeddedFile, [string]>(
			`SELECT f.path AS path, f.sha256 AS sha256 ${BEHIND} ORDER BY f.path`,
		)
		.all(projectId);
	const sections = sqlite
		.query<SectionToEmbed, [string]>(
			`SELECT f.path AS path, f.title AS title, s.heading_path AS heading_path, s.text AS text, s.section_id AS section_id
			FROM sections s JOIN (SELECT f.id AS id, f.path AS path, f.title AS title ${BEHIND}) f ON f.id = s.file_id
			WHERE s.text != ''
			ORDER BY f.path, s.ord`,
		)
		.all(projectId);
	const gone = sqlite
		.query<{ path: string }, [string]>(
			`SELECT v.path AS path FROM vector_files v
			WHERE v.project_id = ? AND NOT EXISTS (SELECT 1 FROM files f WHERE f.project_id = v.project_id AND f.path = v.path)
			ORDER BY v.path`,
		)
		.all(projectId)
		.map(({ path }) => path);
	return { whole, files, gone, sections, round };
}

export function markEmbedded(
	sqlite: Database,
	projectId: string,
	{ files, gone }: Pick<SectionsToEmbed, "files" | "gone">,
): void {
	const put = sqlite.prepare(
		"INSERT INTO vector_files (project_id, path, sha256) VALUES (?, ?, ?) ON CONFLICT (project_id, path) DO UPDATE SET sha256 = excluded.sha256",
	);
	const drop = sqlite.prepare(
		"DELETE FROM vector_files WHERE project_id = ? AND path = ?",
	);
	sqlite.transaction(() => {
		for (const file of files) put.run(projectId, file.path, file.sha256);
		for (const path of gone) drop.run(projectId, path);
	})();
}

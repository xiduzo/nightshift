import type { Database } from "@nightshift/db";
import { knowledgeUseEvents } from "../../../../log";
import type { KnowledgeUseLog } from "../../application/ports";
import type { KnowledgeUseRow } from "../../domain/use";

export function drizzleKnowledgeUseLog(db: Database): KnowledgeUseLog {
	return {
		async events(projectId, types, options) {
			const rows = await knowledgeUseEvents(db, projectId, types, options);
			return rows.flatMap((row): KnowledgeUseRow[] =>
				row.type === "KnowledgeSearched" || row.type === "KnowledgeRead"
					? [row]
					: [],
			);
		},
	};
}

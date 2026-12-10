import type { KnowledgeUseEvent } from "../../contract";
import type { EventInput } from "./events";
import type { KnowledgeVia } from "./space-payloads";

export type { KnowledgeUseEvent } from "../../contract";

export function knowledgeUseEvent(
	projectId: string,
	use: KnowledgeUseEvent["use"],
	via: KnowledgeVia,
):
	| EventInput<"KnowledgeSearched">
	| EventInput<"KnowledgeRead">
	| EventInput<"KnowledgeNotesGiven">
	| EventInput<"KnowledgeNotesJudged">
	| EventInput<"KnowledgeNoteChanged">
	| EventInput<"KnowledgeTidied"> {
	switch (use.kind) {
		case "search":
			return {
				type: "KnowledgeSearched",
				payload: { projectId, query: use.query, hits: use.hits, via },
			};
		case "read":
			return {
				type: "KnowledgeRead",
				payload: {
					projectId,
					path: use.path,
					found: use.found,
					via,
					...(use.from ? { from: use.from } : {}),
					...(use.way ? { way: use.way } : {}),
				},
			};
		case "notes":
			return {
				type: "KnowledgeNotesGiven",
				payload: {
					projectId,
					notes: use.notes,
					leftOut: use.leftOut,
					...(use.flow !== undefined && use.node !== undefined
						? { flow: use.flow, node: use.node }
						: {}),
				},
			};
		case "judged":
			return {
				type: "KnowledgeNotesJudged",
				payload: {
					projectId,
					helped: use.helped,
					wrong: use.wrong,
					...(use.flow !== undefined && use.node !== undefined
						? { flow: use.flow, node: use.node }
						: {}),
				},
			};
		case "changed":
			return {
				type: "KnowledgeNoteChanged",
				payload: {
					projectId,
					note: use.note,
					change: use.change,
					noteScope: use.scope,
					file: use.file,
					...(use.reason ? { reason: use.reason } : {}),
				},
			};
		case "tidied":
			return {
				type: "KnowledgeTidied",
				payload: {
					projectId,
					first: use.first,
					retired: use.retired,
					tried: use.tried,
					waits: use.waits,
					...(use.restored !== undefined && use.folded !== undefined
						? { restored: use.restored, folded: use.folded }
						: {}),
				},
			};
	}
}

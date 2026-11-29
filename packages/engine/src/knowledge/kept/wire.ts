import type { Database } from "@nightshift/db";
import type { Access } from "../../access";
import type {
	KnowledgeDocuments,
	KnowledgeReconciler,
	SpaceStatus,
} from "../sync";
import { drizzleNoteUseLog } from "./adapters/out/drizzle-note-use-log";
import { listKeptLearnings } from "./application/list-kept-learnings";
import { listNoteMoments } from "./application/list-note-moments";
import { listRetiredLearnings } from "./application/list-retired-learnings";
import { moveNote } from "./application/move-note";
import type { KeptFolder, NoteUseLog, ScopeFlows } from "./application/ports";
import { restoreNote } from "./application/restore-note";
import { retireNote } from "./application/retire-note";
import type { FiledReads } from "./domain/filed";

/**
 * The wiring of knowledge/kept: the one place that builds its real adapters
 * and binds each use case to its ports.
 */

/** What the knowledge gives knowledge/kept: the ports another slice fills, and what the real adapter stands on. */
export type KeptDeps = {
	/** Who may act in a Space (`openSpace` of the engine's `access`). */
	access: Pick<Access, "openSpace">;
	/** The event log: which kept notes the sessions of the steps got. */
	db: Database;
	/** The learning folder of each project on this computer (`knowledge/learnings`). */
	folder: KeptFolder;
	/** The knowledge documents of the projects (`sync`). */
	documents: Pick<KnowledgeDocuments, "open">;
	/** The content by hash, on this computer. */
	archive: FiledReads["archive"];
	status: Pick<SpaceStatus, "spaceOf">;
	/** Holds the folder as a step does: the reconcile at `done` publishes the change. */
	holds: Pick<KnowledgeReconciler, "startStep">;
	/** The flows of the projects: a scope names a flow and a node of them. */
	flows: ScopeFlows;
	now: () => number;
};

/** The use cases of knowledge/kept, bound to their ports. */
export type Kept = {
	/** Lists the notes people kept in a project. */
	listKeptLearnings: ReturnType<typeof listKeptLearnings>;
	/** Lists when the first run of each flow got each kept note of a project. */
	listNoteMoments: ReturnType<typeof listNoteMoments>;
	/** Lists the notes a person retired in a project. */
	listRetiredLearnings: ReturnType<typeof listRetiredLearnings>;
	/** Retires one kept note. */
	retireNote: ReturnType<typeof retireNote>;
	/** Restores one retired note. */
	restoreNote: ReturnType<typeof restoreNote>;
	/** Moves one kept note to another scope. */
	moveNote: ReturnType<typeof moveNote>;
	/** Which kept notes the sessions of a project's steps got: the look back at a run reads them. */
	noteUses: NoteUseLog["uses"];
};

export function wireKept(deps: KeptDeps): Kept {
	const { access, folder, documents, archive, status, holds, flows, now } =
		deps;
	const noteUses = drizzleNoteUseLog(deps.db);
	return {
		listKeptLearnings: listKeptLearnings({
			status,
			documents,
			archive,
			flows,
			noteUses,
			now,
		}),
		listNoteMoments: listNoteMoments({ status, documents, archive, noteUses }),
		listRetiredLearnings: listRetiredLearnings({ status, documents, archive }),
		retireNote: retireNote({ access, folder, holds, now }),
		restoreNote: restoreNote({ access, folder, holds }),
		moveNote: moveNote({ access, folder, flows, holds }),
		noteUses: noteUses.uses,
	};
}

import type { Database } from "@nightshift/db";
import type { Access } from "../../access";
import type {
	KnowledgeDocuments,
	KnowledgeReconciler,
	SpaceStatus,
} from "../sync";
import { drizzleNoteUseLog } from "./adapters/out/drizzle-note-use-log";
import { keepNote } from "./application/keep-note";
import { keepTrialNote } from "./application/keep-trial-note";
import { listKeptLearnings } from "./application/list-kept-learnings";
import { listNoteMoments } from "./application/list-note-moments";
import { listRetiredLearnings } from "./application/list-retired-learnings";
import { moveNote } from "./application/move-note";
import type { KeptFolder, NoteUseLog, ScopeFlows } from "./application/ports";
import { restoreNote } from "./application/restore-note";
import { retireNote } from "./application/retire-note";
import { retireNoteByRule } from "./application/retire-note-by-rule";
import type { FiledReads } from "./domain/filed";

export type KeptDeps = {
	access: Pick<Access, "openSpace">;
	db: Database;
	folder: KeptFolder;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: FiledReads["archive"];
	status: Pick<SpaceStatus, "spaceOf">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	flows: ScopeFlows;
	now: () => number;
};

export type Kept = {
	listKeptLearnings: ReturnType<typeof listKeptLearnings>;
	listNoteMoments: ReturnType<typeof listNoteMoments>;
	listRetiredLearnings: ReturnType<typeof listRetiredLearnings>;
	retireNote: ReturnType<typeof retireNote>;
	restoreNote: ReturnType<typeof restoreNote>;
	keepNote: ReturnType<typeof keepNote>;
	keepTrialNote: ReturnType<typeof keepTrialNote>;
	retireNoteByRule: ReturnType<typeof retireNoteByRule>;
	moveNote: ReturnType<typeof moveNote>;
	noteUses: NoteUseLog["uses"];
};

export function wireKept(deps: KeptDeps): Kept {
	const { access, folder, documents, archive, status, holds, flows, now } =
		deps;
	const noteUses = drizzleNoteUseLog(deps.db);
	return {
		listKeptLearnings: listKeptLearnings({
			access,
			status,
			documents,
			archive,
			flows,
			noteUses,
			now,
		}),
		listNoteMoments: listNoteMoments({
			access,
			status,
			documents,
			archive,
			noteUses,
		}),
		listRetiredLearnings: listRetiredLearnings({
			access,
			status,
			documents,
			archive,
		}),
		retireNote: retireNote({ access, folder, holds, now }),
		restoreNote: restoreNote({ access, folder, holds }),
		keepNote: keepNote({ access, folder, holds, now }),
		keepTrialNote: keepTrialNote({ folder, holds, now }),
		retireNoteByRule: retireNoteByRule({ folder, holds, now }),
		moveNote: moveNote({ access, folder, flows, holds }),
		noteUses: noteUses.uses,
	};
}

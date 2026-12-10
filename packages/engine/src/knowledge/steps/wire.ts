import {
	knowledgeBrief,
	knowledgeEnv,
	knowledgeTools,
} from "@nightshift/agents/knowledge";
import { asBridgedTools } from "@nightshift/agents/tools";
import type {
	CommandKnowledge,
	KnowledgeRequest,
	SessionKnowledge,
	SessionStep,
} from "../../contract";
import type {
	KnowledgeFiles,
	KnowledgeFolders,
	KnowledgeReader,
} from "../files";
import type { Learnings } from "../learnings";
import type { PageReaders, ReaderSecret } from "../readers";
import type { KnowledgeSearch } from "../search";
import type { KnowledgeReconciler } from "../sync";
import { langgraphKeptNotes } from "./adapters/out/langgraph-kept-notes";
import { openCommandKnowledge } from "./application/open-command-knowledge";
import { openSessionKnowledge } from "./application/open-session-knowledge";
import type { NoteRecords, StepBrief } from "./application/ports";

export type StepsDeps = {
	folders: Pick<KnowledgeFolders, "folder" | "ensure" | "scan">;
	files: Pick<KnowledgeFiles, "writeIndex" | "openView">;
	reconciler: Pick<KnowledgeReconciler, "startStep">;
	reader: Pick<KnowledgeReader, "read">;
	search: Pick<KnowledgeSearch, "search" | "refresh">;
	learnings: Pick<Learnings, "keepReported">;
	records: NoteRecords;
	readers?: Pick<PageReaders, "forStep">;
};

export type Steps = {
	forCommand(
		projectId: string,
		step?: { secret?: ReaderSecret },
	): Promise<CommandKnowledge>;
	forSession(
		request: KnowledgeRequest,
		step?: SessionStep,
	): Promise<SessionKnowledge>;
};

const brief: StepBrief = {
	env: knowledgeEnv,
	session: ({ folder, holds, projectId, tools, onUse, learnings, notes }) =>
		knowledgeBrief({
			folder,
			holds,
			tools: asBridgedTools(
				knowledgeTools(tools, { project: { id: projectId } }, { onUse }),
			),
			learnings,
			notes,
		}),
};

export function wireSteps(deps: StepsDeps): Steps {
	const ports = {
		holds: deps.reconciler,
		folders: deps.folders,
		files: deps.files,
		reader: deps.reader,
		search: deps.search,
		learnings: deps.learnings,
		notes: langgraphKeptNotes(deps.folders),
		records: deps.records,
		...(deps.readers ? { readers: deps.readers } : {}),
		brief,
	};
	const command = openCommandKnowledge(ports);
	const session = openSessionKnowledge(ports);
	return {
		forCommand: (projectId, step = {}) =>
			command({
				projectId,
				...(step.secret ? { secret: step.secret } : {}),
			}),
		forSession: (request, step) =>
			session({ request, ...(step ? { step } : {}) }),
	};
}

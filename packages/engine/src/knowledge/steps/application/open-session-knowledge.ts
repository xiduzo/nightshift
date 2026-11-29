import type { KnowledgePort, KnowledgeUse } from "@nightshift/agents/knowledge";
import type { AgentEvent } from "@nightshift/agents/types";
import {
	isLearningScope,
	knowledgeFolderPath,
	type LearningScope,
	PROJECT_SCOPE,
} from "@nightshift/flows";
import type {
	KnowledgeRequest,
	KnowledgeUseEvent,
	SessionKnowledge,
	SessionStep,
} from "../../../contract";
import type { FolderSnapshot } from "../../../folder-snapshot";
import {
	inFolders,
	type KnowledgeFiles,
	type KnowledgeFolders,
	type KnowledgeReader,
	type KnowledgeView,
} from "../../files";
import type { Learnings } from "../../learnings";
import type { KnowledgeSearch } from "../../search";
import type { KnowledgeReconciler } from "../../sync";
import {
	type KeptNoteItem,
	MAX_NOTE_FILES,
	scopeNamespace,
} from "../domain/kept-notes";
import { type StepNotes, stepNotes } from "../domain/step-notes";
import type { KeptNotes, StepBrief } from "./ports";

export type OpenSessionKnowledgePorts = {
	holds: Pick<KnowledgeReconciler, "startStep">;
	folders: Pick<KnowledgeFolders, "folder" | "scan">;
	files: Pick<KnowledgeFiles, "writeIndex" | "openView">;
	reader: Pick<KnowledgeReader, "read">;
	search: Pick<KnowledgeSearch, "search" | "refresh">;
	learnings: Pick<Learnings, "keepReported">;
	notes: KeptNotes;
	brief: Pick<StepBrief, "env" | "session">;
};

/** What the session asks of the knowledge, and the step of the run it is for. */
export type OpenSessionKnowledge = {
	request: KnowledgeRequest;
	step?: SessionStep;
};

/** A session that gets none of the knowledge. */
const nothing = {
	contribution: {},
	events: (events: AsyncIterable<AgentEvent>) => events,
} satisfies Omit<SessionKnowledge, "done">;

/**
 * An Agent session starts: it holds the folder (a reconcile first) and
 * gives its path in `NS_KNOWLEDGE`. When the folder has files or the node
 * asks for it, the session also gets the folder to read with a fresh
 * `INDEX.md`, the brief with the tools and the notes people kept (ADR 46),
 * and for a step of a run its learnings. The index of the search catches
 * up with the folder from now on. It gets nothing when the request asks
 * for nothing.
 *
 * The kept notes are those of the step's node, then of the run's top flow,
 * then of the project (`knowledgeAt`, ADR 47). A session outside a flow's
 * run gets the project's only.
 *
 * With `knowledgeOnly`: a view of those folders instead, even when it is
 * empty, and the kept notes only of the files in it. The view goes when
 * the step ends. A view that cannot be made gives no knowledge, never the
 * whole folder.
 */
export const openSessionKnowledge =
	(ports: OpenSessionKnowledgePorts) =>
	async ({
		request,
		step = {},
	}: OpenSessionKnowledge): Promise<SessionKnowledge> => {
		const { knowledgeOnly, knowledge, knowledgeAt: at } = request;
		const asked = knowledgeOnly ?? knowledge;
		if (!asked) return { ...nothing, done: async () => {} };
		const { projectId } = asked;
		const hold = await ports.holds.startStep(projectId);
		const path = ports.folders.folder(projectId);
		if (knowledgeOnly) {
			const only = knowledgeOnly.folders;
			let view: KnowledgeView;
			let snapshot: FolderSnapshot;
			try {
				// After the reconcile, which writes the folder.
				snapshot = await ports.folders.scan(projectId);
				view = await ports.files.openView(path, snapshot.readable, only);
			} catch (error) {
				console.warn("The knowledge was left out:", error);
				return { ...nothing, done: hold.done };
			}
			refreshSearch(ports, projectId, snapshot);
			const done = async () => {
				try {
					await view.remove();
				} finally {
					await hold.done();
				}
			};
			// After the reconcile, which writes the kept files.
			const notes = await keptNotes(ports, projectId, at, only);
			return given(ports, {
				projectId,
				shown: view.path,
				step,
				...(at ? { flow: at.flow, at } : {}),
				done,
				notes,
				only,
			});
		}
		const plain: SessionKnowledge = {
			...nothing,
			contribution: { env: ports.brief.env(path) },
			done: hold.done,
		};
		let snapshot: FolderSnapshot;
		try {
			// After the reconcile, which writes the folder.
			snapshot = await ports.folders.scan(projectId);
			if (snapshot.readable.length === 0 && !knowledge?.always) return plain;
			await ports.files.writeIndex(snapshot);
		} catch (error) {
			console.warn("The knowledge folder was left out:", error);
			return plain;
		}
		refreshSearch(ports, projectId, snapshot);
		const notes = await keptNotes(ports, projectId, at);
		return given(ports, {
			projectId,
			shown: path,
			step,
			...(at ? { flow: at.flow, at } : {}),
			done: hold.done,
			notes,
		});
	};

/**
 * The kept notes the session gets (ADR 46, ADR 47), read from the store
 * of the kept files as the reconcile left them: those of the step's node,
 * then of the run's top flow, then of the project, within the limits of
 * `stepNotes`. With `only`: the notes of the files in those folders.
 * Notes that cannot be read are left out: the step goes on.
 */
async function keptNotes(
	ports: Pick<OpenSessionKnowledgePorts, "notes">,
	projectId: string,
	at: KnowledgeRequest["knowledgeAt"],
	only?: readonly string[],
): Promise<StepNotes> {
	const scopes: LearningScope[] = [
		...(at && isLearningScope({ kind: "node", ...at })
			? [
					{ kind: "node" as const, ...at },
					{ kind: "flow" as const, flow: at.flow },
				]
			: []),
		PROJECT_SCOPE,
	];
	try {
		const found = await Promise.all(
			scopes.map(async (scope): Promise<KeptNoteItem[]> => {
				const namespace = scopeNamespace(projectId, scope);
				const items = await ports.notes.search(namespace, {
					limit: MAX_NOTE_FILES * MAX_NOTE_FILES,
				});
				// A flow's namespace is before its nodes' too: only its own notes.
				return items.filter(
					(item) =>
						item.namespace.length === namespace.length &&
						(!only || inFolders(item.value.file, only)),
				);
			}),
		);
		return stepNotes(found);
	} catch (error) {
		console.warn("The kept notes were left out:", error);
		return { notes: [], leftOut: 0 };
	}
}

/** The index catches up with the folder from now on, not at the first search. */
function refreshSearch(
	ports: Pick<OpenSessionKnowledgePorts, "search">,
	projectId: string,
	snapshot: FolderSnapshot,
): void {
	ports.search.refresh(projectId, snapshot).catch((error) => {
		console.warn(
			"The knowledge search index was not brought up to date:",
			error,
		);
	});
}

/**
 * The knowledge tools' port in the run's project only, and in `only` when
 * given: a file outside those folders is not there for this agent.
 */
function toolsPort(
	ports: Pick<OpenSessionKnowledgePorts, "search" | "reader">,
	only?: readonly string[],
): KnowledgePort {
	return {
		searchKnowledge: (id, query, limit) =>
			ports.search.search(id, query, {
				limit,
				...(only ? { folders: only } : {}),
			}),
		readKnowledge: async (id, path, maxBytes, from) => {
			if (!only) return ports.reader.read(id, path, maxBytes, from);
			// A file outside the folders is not there for this agent.
			const clean = knowledgeFolderPath(path);
			if (clean === null || !inFolders(clean, only)) return null;
			return ports.reader.read(id, clean, maxBytes, from);
		},
	};
}

/** The session's events, each with the uses of the knowledge that came before it in front. */
async function* withUses(
	events: AsyncIterable<AgentEvent>,
	uses: KnowledgeUseEvent[],
): AsyncGenerator<AgentEvent | KnowledgeUseEvent> {
	for await (const event of events) {
		yield* uses.splice(0);
		yield event;
	}
	yield* uses.splice(0);
}

/**
 * What a session gets of the knowledge: `shown` in `NS_KNOWLEDGE`, to read
 * and in the line; the kept notes, and the event that says which it got;
 * the tools, in `only` when given; and for a step of a run, the learnings,
 * kept in the project's folder as proposed for the run's flow.
 */
function given(
	ports: Pick<
		OpenSessionKnowledgePorts,
		"search" | "reader" | "learnings" | "brief"
	>,
	session: {
		projectId: string;
		shown: string;
		step: SessionStep;
		/** The flow the run started from: what the step proposes to learn is for it. */
		flow?: string;
		/** Where the step is: the event of the notes it got says it. */
		at?: { flow: string; node: string };
		done: () => Promise<void>;
		notes: StepNotes;
		only?: readonly string[];
	},
): SessionKnowledge {
	const { projectId, shown, step, flow, at, done, notes, only } = session;
	const proposedFor: LearningScope | undefined =
		flow !== undefined && isLearningScope({ kind: "flow", flow })
			? { kind: "flow", flow }
			: undefined;
	const { runId, stepId } = step;
	// The tools answer while the harness waits: their uses go out before its next event.
	const uses: KnowledgeUseEvent[] = [];
	// Which kept notes the session got: before its first event.
	if (notes.notes.length > 0 || notes.leftOut > 0) {
		uses.push({
			type: "knowledge",
			projectId,
			use: {
				kind: "notes",
				notes: notes.notes.map((note) => note.id),
				leftOut: notes.leftOut,
				...(at ? { flow: at.flow, node: at.node } : {}),
			},
		});
	}
	const onUse = (id: string, use: KnowledgeUse) => {
		uses.push({ type: "knowledge", projectId: id, use });
	};
	return {
		contribution: ports.brief.session({
			folder: shown,
			projectId,
			tools: toolsPort(ports, only),
			onUse,
			// An agent of a run that reads the knowledge may propose to add to it.
			learnings: runId !== undefined,
			notes: notes.notes.map((note) => note.text),
		}),
		events: (events) =>
			withUses(
				runId === undefined
					? events
					: ports.learnings.keepReported({
							events,
							projectId,
							step: { runId, ...(stepId !== undefined ? { stepId } : {}) },
							...(proposedFor ? { scope: proposedFor } : {}),
						}),
				uses,
			),
		done,
	};
}

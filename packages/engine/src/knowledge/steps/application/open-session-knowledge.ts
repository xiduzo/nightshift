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
import { usesByFile } from "../domain/file-use";
import {
	type KeptNoteItem,
	keptPathOf,
	MAX_NOTE_FILES,
	scopeNamespace,
} from "../domain/kept-notes";
import { namedNotes, type StepNotes, stepNotes } from "../domain/step-notes";
import type { KeptNotes, NoteRecords, StepBrief } from "./ports";

export type OpenSessionKnowledgePorts = {
	holds: Pick<KnowledgeReconciler, "startStep">;
	folders: Pick<KnowledgeFolders, "folder" | "scan">;
	files: Pick<KnowledgeFiles, "writeIndex" | "openView">;
	reader: Pick<KnowledgeReader, "read">;
	search: Pick<KnowledgeSearch, "search" | "refresh">;
	learnings: Pick<Learnings, "keepReported">;
	notes: KeptNotes;
	records: NoteRecords;
	brief: Pick<StepBrief, "env" | "session">;
};

export type OpenSessionKnowledge = {
	request: KnowledgeRequest;
	step?: SessionStep;
};

const nothing = {
	contribution: {},
	events: (events: AsyncIterable<AgentEvent>) => events,
} satisfies Omit<SessionKnowledge, "done">;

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
				snapshot = hold.snapshot ?? (await ports.folders.scan(projectId));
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
			const notes = await keptNotes(ports, projectId, at, only);
			return given(ports, {
				projectId,
				shown: view.path,
				holds: view.holds,
				files: filesOf(snapshot, only),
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
		let holds: string;
		try {
			snapshot = hold.snapshot ?? (await ports.folders.scan(projectId));
			if (snapshot.readable.length === 0 && !knowledge?.always) return plain;
			holds = await ports.files.writeIndex(snapshot);
		} catch (error) {
			console.warn("The knowledge folder was left out:", error);
			return plain;
		}
		refreshSearch(ports, projectId, snapshot);
		const notes = await keptNotes(ports, projectId, at);
		return given(ports, {
			projectId,
			shown: path,
			holds,
			files: filesOf(snapshot),
			step,
			...(at ? { flow: at.flow, at } : {}),
			done: hold.done,
			notes,
		});
	};

function filesOf(
	snapshot: FolderSnapshot,
	only?: readonly string[],
): ReadonlySet<string> {
	return new Set(
		snapshot.readable
			.map((file) => file.path)
			.filter((path) => !only || inFolders(path, only)),
	);
}

async function keptNotes(
	ports: Pick<OpenSessionKnowledgePorts, "notes" | "records">,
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
				return items.filter(
					(item) =>
						item.namespace.length === namespace.length &&
						(!only || inFolders(keptPathOf(item.value.file), only)),
				);
			}),
		);
		const records = await ports.records.records(projectId).catch((error) => {
			console.warn("The record of the notes was left out:", error);
			return new Map();
		});
		return stepNotes(found, records);
	} catch (error) {
		console.warn("The kept notes were left out:", error);
		return { notes: [], leftOut: 0 };
	}
}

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
			const clean = knowledgeFolderPath(path);
			if (clean === null || !inFolders(clean, only)) return null;
			return ports.reader.read(id, clean, maxBytes, from);
		},
	};
}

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

async function* judged(
	events: AsyncIterable<AgentEvent>,
	onReport: (report: Extract<AgentEvent, { type: "report" }>) => void,
): AsyncGenerator<AgentEvent> {
	for await (const event of events) {
		if (event.type === "report") onReport(event);
		yield event;
	}
}

async function* readByFile(
	events: AsyncIterable<AgentEvent>,
	onCall: (call: Extract<AgentEvent, { type: "tool-end" }>) => void,
): AsyncGenerator<AgentEvent> {
	for await (const event of events) {
		if (event.type === "tool-end") onCall(event);
		yield event;
	}
}

function given(
	ports: Pick<
		OpenSessionKnowledgePorts,
		"search" | "reader" | "learnings" | "brief"
	>,
	session: {
		projectId: string;
		shown: string;
		holds: string;
		files: ReadonlySet<string>;
		step: SessionStep;
		flow?: string;
		at?: { flow: string; node: string };
		done: () => Promise<void>;
		notes: StepNotes;
		only?: readonly string[];
	},
): SessionKnowledge {
	const { projectId, shown, holds, files, step, flow, at, done, notes, only } =
		session;
	const proposedFor: LearningScope | undefined =
		flow !== undefined && isLearningScope({ kind: "flow", flow })
			? { kind: "flow", flow }
			: undefined;
	const { runId, stepId } = step;
	const uses: KnowledgeUseEvent[] = [];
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
			holds,
			projectId,
			tools: toolsPort(ports, only),
			onUse,
			learnings: runId !== undefined,
			notes: notes.notes.map(({ ref, text, day, trial }) => ({
				id: ref,
				text,
				day,
				trial,
			})),
		}),
		events: (all) => {
			const events = readByFile(all, (call) => {
				for (const use of usesByFile(shown, files, call)) {
					onUse(projectId, use);
				}
			});
			return withUses(
				judged(
					runId === undefined
						? events
						: ports.learnings.keepReported({
								events,
								projectId,
								step: { runId, ...(stepId !== undefined ? { stepId } : {}) },
								...(proposedFor ? { scope: proposedFor } : {}),
								onChange: (use) => {
									uses.push({ type: "knowledge", projectId, use });
								},
							}),
					(report) => {
						const helped = namedNotes(notes.notes, report.helped);
						const wrong = namedNotes(notes.notes, report.wrong);
						if (helped.length === 0 && wrong.length === 0) return;
						uses.push({
							type: "knowledge",
							projectId,
							use: {
								kind: "judged",
								helped,
								wrong,
								...(at ? { flow: at.flow, node: at.node } : {}),
							},
						});
					},
				),
				uses,
			);
		},
		done,
	};
}

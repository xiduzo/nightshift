import type { FlowDocuments } from "../../../../documents";
import type { FlowStore } from "../../application/ports";
import type { FlowRead } from "../../domain/flow-json";
import {
	flowIdOf,
	flowRevisions,
	flowSources,
	type LastRevisions,
	lastRevisions,
	NO_REVISIONS,
} from "./yjs-flow-encoding";
import { mergeFlowDocuments, planFlowMerge } from "./yjs-flow-merge";
import {
	keepOutputTypes,
	keepShapes,
	removeFlow,
	saveFlow,
} from "./yjs-flow-saves";
import { dismissNotice, flowNotices, noteOnce } from "./yjs-notices";
import { readSchedules, saveSchedules } from "./yjs-schedules";

export function yjsFlowStore(deps: {
	documents: Pick<FlowDocuments, "open" | "withHistory" | "historyGeneration">;
}): FlowStore {
	const { documents } = deps;
	const open = (projectId: string) => documents.open(projectId);
	const withHistory = documents.withHistory.bind(documents);
	const known = new Map<
		string,
		{ generation: number; revisions: LastRevisions }
	>();

	async function revisionsOf(projectId: string): Promise<LastRevisions> {
		const found = known.get(projectId);
		if (found?.generation === documents.historyGeneration(projectId)) {
			return found.revisions;
		}
		return withHistory(projectId, async (document) => {
			const revisions = lastRevisions(document);
			known.set(projectId, {
				generation: documents.historyGeneration(projectId),
				revisions,
			});
			return revisions;
		});
	}

	async function sources(projectId: string, read: FlowRead = {}) {
		const revisions = read.revisions
			? await revisionsOf(projectId)
			: NO_REVISIONS;
		return flowSources(await open(projectId), revisions);
	}

	return {
		read: sources,

		async save(projectId, save) {
			return withHistory(projectId, async (document) => {
				await saveFlow(document, save);
				return flowSources(document, NO_REVISIONS);
			});
		},

		async remove(projectId, name) {
			await removeFlow(await open(projectId), name);
		},

		async keepShapes(projectId, keep) {
			return withHistory(
				projectId,
				async (document) => (await keepShapes(document, keep)) !== null,
			);
		},

		async keepOutputTypes(projectId, keep) {
			return withHistory(
				projectId,
				async (document) => (await keepOutputTypes(document, keep)) !== null,
			);
		},

		async revisions(projectId, name) {
			const document = await open(projectId);
			const flowId = flowIdOf(document, name);
			if (flowId === null) return [];
			return withHistory(projectId, async (held) =>
				flowRevisions(held, flowId),
			);
		},

		async schedules(projectId) {
			return readSchedules(await open(projectId));
		},

		async saveSchedules(projectId, schedules) {
			await saveSchedules(await open(projectId), schedules);
		},

		async notices(projectId) {
			return flowNotices(await open(projectId));
		},

		async note(projectId, marker, notice) {
			await noteOnce(await open(projectId), marker, notice);
		},

		async dismissNotice(projectId, noticeId) {
			await dismissNotice(await open(projectId), noticeId);
		},

		async planMerge(source, destination, persons) {
			return planFlowMerge(
				await open(source),
				await open(destination),
				persons,
			);
		},

		async merge(source, destination, merge) {
			return withHistory(source, (from) =>
				withHistory(destination, (into) =>
					mergeFlowDocuments(from, into, merge),
				),
			);
		},
	};
}

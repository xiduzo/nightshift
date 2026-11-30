import type {
	AgentChoice,
	Flow,
	FlowIssue,
	FlowListItem,
	LoadedFlow,
	ProjectFlowMap,
} from "@nightshift/flows";
import type { Actor } from "../contract";
import type {
	FlowEditing,
	FlowRevisionItem,
	FlowRevisionView,
} from "./editing";
import type { FlowNotice } from "./store";
import type {
	FlowExport,
	FlowTransfer,
	SavedFlow,
	StarterImport,
} from "./transfer";

export type FlowImportOptions = { agents?: readonly AgentChoice[] };

export type SpaceFlows = {
	list(projectId: string): Promise<FlowListItem[]>;
	get(projectId: string, name: string): Promise<LoadedFlow>;
	map(projectId: string): Promise<ProjectFlowMap>;
	save(projectId: string, name: string, flow: Flow): Promise<FlowIssue[]>;
	remove(projectId: string, name: string): Promise<void>;
	notices(projectId: string): Promise<FlowNotice[]>;
	dismissNotice(projectId: string, noticeId: string): Promise<void>;
	revisions(projectId: string, name: string): Promise<FlowRevisionItem[]>;
	revision(
		projectId: string,
		name: string,
		revisionId: string,
		against?: string,
	): Promise<FlowRevisionView>;
	restore(
		projectId: string,
		name: string,
		revisionId: string,
	): Promise<FlowIssue[]>;
	export(projectId: string, name: string): Promise<FlowExport>;
	import(
		projectId: string,
		name: string,
		json: string,
		options?: FlowImportOptions,
	): Promise<SavedFlow>;
	importStarters(
		projectId: string,
		options?: FlowImportOptions,
	): Promise<StarterImport>;
	copy(
		projectId: string,
		name: string,
		to: { projectId: string; name: string },
	): Promise<SavedFlow>;
};

export function wireFlows(deps: {
	editing: Omit<
		FlowEditing,
		"listKeptValues" | "resetKeptValue" | "listNodeMemory" | "forgetNodeMemory"
	>;
	transfer: Pick<
		FlowTransfer,
		"exportFlow" | "importFlow" | "importStarters" | "copyFlow"
	>;
}): (spaceId: string, actor: Actor) => SpaceFlows {
	const { editing, transfer } = deps;
	return (spaceId, actor) => ({
		list: (projectId) => editing.listFlows(actor, { spaceId, projectId }),
		get: (projectId, name) =>
			editing.readFlow(actor, { spaceId, projectId, name }),
		map: (projectId) => editing.readFlowMap(actor, { spaceId, projectId }),
		save: (projectId, name, flow) =>
			editing.saveFlow(actor, { spaceId, projectId, name, flow }),
		remove: (projectId, name) =>
			editing.removeFlow(actor, { spaceId, projectId, name }),
		notices: (projectId) =>
			editing.listFlowNotices(actor, { spaceId, projectId }),
		dismissNotice: (projectId, noticeId) =>
			editing.dismissFlowNotice(actor, { spaceId, projectId, noticeId }),
		revisions: (projectId, name) =>
			editing.listFlowRevisions(actor, { spaceId, projectId, name }),
		revision: (projectId, name, revisionId, against) =>
			editing.readFlowRevision(actor, {
				spaceId,
				projectId,
				name,
				revisionId,
				...(against !== undefined ? { against } : {}),
			}),
		restore: (projectId, name, revisionId) =>
			editing.restoreFlowRevision(actor, {
				spaceId,
				projectId,
				name,
				revisionId,
			}),
		export: (projectId, name) =>
			transfer.exportFlow(actor, { spaceId, projectId, name }),
		import: (projectId, name, json, options = {}) =>
			transfer.importFlow(actor, {
				spaceId,
				projectId,
				name,
				json,
				...(options.agents ? { agents: options.agents } : {}),
			}),
		importStarters: (projectId, options = {}) =>
			transfer.importStarters(actor, {
				spaceId,
				projectId,
				...(options.agents ? { agents: options.agents } : {}),
			}),
		copy: (projectId, name, to) =>
			transfer.copyFlow(actor, { spaceId, projectId, name, to }),
	});
}

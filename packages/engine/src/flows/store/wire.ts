import type {
	Flow,
	FlowIssue,
	FlowSources,
	Schedule,
	ScheduleIssue,
} from "@nightshift/flows";
import { now as timeNow } from "@nightshift/time";
import type { FlowDocuments } from "../../documents";
import { yjsFlowStore } from "./adapters/out/yjs-flow-store";
import { dismissProjectFlowNotice } from "./application/dismiss-project-flow-notice";
import { keepFlowOutputTypes } from "./application/keep-flow-output-types";
import { keepFlowShapes } from "./application/keep-flow-shapes";
import { listProjectFlowNotices } from "./application/list-project-flow-notices";
import { listProjectFlowRevisions } from "./application/list-project-flow-revisions";
import type { FlowStore, ProjectSpaces, ThisDevice } from "./application/ports";
import { readProjectFlows } from "./application/read-project-flows";
import {
	type ProjectSchedules,
	readProjectSchedules,
} from "./application/read-project-schedules";
import { removeProjectFlow } from "./application/remove-project-flow";
import {
	type SaveFlowOptions,
	saveProjectFlow,
} from "./application/save-project-flow";
import { saveProjectSchedules } from "./application/save-project-schedules";
import type { FlowRead, FlowRevision } from "./domain/flow-json";
import type { OutputType, StepShapes } from "./domain/inferred";
import type { FlowNotice, NewNotice } from "./domain/notices";

export type FlowMerges = Pick<FlowStore, "planMerge" | "merge">;

export type ProjectFlows = {
	flows(projectId: string, read?: FlowRead): Promise<FlowSources>;
	save(
		projectId: string,
		name: string,
		flow: Flow,
		options?: SaveFlowOptions,
	): Promise<FlowIssue[]>;
	remove(projectId: string, name: string): Promise<void>;
	keepShapes(
		projectId: string,
		name: string,
		node: { id: string; type: string },
		shapes: StepShapes,
	): Promise<boolean>;
	keepOutputTypes(
		projectId: string,
		name: string,
		types: readonly OutputType[],
	): Promise<boolean>;
	revisions(projectId: string, name: string): Promise<FlowRevision[]>;
	schedules(
		projectId: string,
		options?: { validate?: boolean },
	): Promise<ProjectSchedules>;
	saveSchedules(
		projectId: string,
		schedules: readonly Schedule[],
	): Promise<ScheduleIssue[]>;
	notices(projectId: string): Promise<FlowNotice[]>;
	note(
		projectId: string,
		marker: string,
		notice: Pick<NewNotice, "kind" | "message">,
	): Promise<void>;
	dismissNotice(projectId: string, noticeId: string): Promise<void>;
};

export function wireStore(deps: {
	documents: Pick<FlowDocuments, "open" | "withHistory" | "historyGeneration">;
	project(projectId: string): Promise<{ spaceId: string }>;
	deviceId: string | (() => Promise<string>);
	now?: () => number;
}): ProjectFlows & { merges: FlowMerges } {
	const clock = deps.now ?? timeNow;
	const store = yjsFlowStore({ documents: deps.documents });
	const projects: ProjectSpaces = {
		spaceOf: async (projectId) => (await deps.project(projectId)).spaceId,
	};
	const { deviceId } = deps;
	const device: ThisDevice = {
		id: async () => (typeof deviceId === "string" ? deviceId : deviceId()),
	};
	const ports = { store, projects, device, clock };

	const flows = readProjectFlows(ports);
	const save = saveProjectFlow(ports);
	const remove = removeProjectFlow(ports);
	const keepShapes = keepFlowShapes(ports);
	const keepOutputTypes = keepFlowOutputTypes(ports);
	const revisions = listProjectFlowRevisions(ports);
	const schedules = readProjectSchedules(ports);
	const saveSchedules = saveProjectSchedules(ports);
	const notices = listProjectFlowNotices(ports);
	const dismissNotice = dismissProjectFlowNotice(ports);

	return {
		flows: (projectId, read = {}) => flows({ projectId, ...read }),
		save: (projectId, name, flow, options = {}) =>
			save({ projectId, name, flow, ...options }),
		remove: (projectId, name) => remove({ projectId, name }),
		keepShapes: (projectId, name, node, shapes) =>
			keepShapes({ projectId, name, node, shapes }),
		keepOutputTypes: (projectId, name, types) =>
			keepOutputTypes({ projectId, name, types }),
		revisions: (projectId, name) => revisions({ projectId, name }),
		schedules: (projectId, options = {}) =>
			schedules({
				projectId,
				...(options.validate !== undefined
					? { validate: options.validate }
					: {}),
			}),
		saveSchedules: (projectId, list) =>
			saveSchedules({ projectId, schedules: list }),
		notices: (projectId) => notices({ projectId }),
		note: async (projectId, marker, notice) =>
			store.note(projectId, marker, {
				...notice,
				deviceId: await device.id(),
				at: clock(),
			}),
		dismissNotice: (projectId, noticeId) =>
			dismissNotice({ projectId, noticeId }),
		merges: {
			planMerge: (source, destination, persons) =>
				store.planMerge(source, destination, persons),
			merge: (source, destination, merge) =>
				store.merge(source, destination, merge),
		},
	};
}

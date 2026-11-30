import type { Flow, FlowIssue } from "@nightshift/flows";
import type { RevisionKind } from "../domain/flow-json";
import { checkFlowName, savedIssues } from "../domain/flow-save";
import type { Clock, FlowStore, ProjectSpaces, ThisDevice } from "./ports";

export type SaveProjectFlowPorts = {
	store: Pick<FlowStore, "save">;
	projects: ProjectSpaces;
	device: ThisDevice;
	clock: Clock;
};

export type SaveFlowOptions = {
	kind?: RevisionKind;
	personId?: string | undefined;
};

export const saveProjectFlow =
	(ports: SaveProjectFlowPorts) =>
	async (
		request: { projectId: string; name: string; flow: Flow } & SaveFlowOptions,
	): Promise<FlowIssue[]> => {
		const { projectId, name, flow } = request;
		checkFlowName(name);
		await ports.projects.spaceOf(projectId);
		const deviceId = await ports.device.id();
		const stored = await ports.store.save(projectId, {
			name,
			flow,
			kind: request.kind ?? "save",
			personId: request.personId ?? null,
			deviceId,
			at: ports.clock(),
		});
		return savedIssues(flow, name, stored);
	};

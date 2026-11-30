import type { OutputType } from "../domain/inferred";
import type { Clock, FlowStore, ProjectSpaces, ThisDevice } from "./ports";

export type KeepFlowOutputTypesPorts = {
	store: Pick<FlowStore, "keepOutputTypes">;
	projects: ProjectSpaces;
	device: ThisDevice;
	clock: Clock;
};

export const keepFlowOutputTypes =
	(ports: KeepFlowOutputTypesPorts) =>
	async (request: {
		projectId: string;
		name: string;
		types: readonly OutputType[];
	}): Promise<boolean> => {
		await ports.projects.spaceOf(request.projectId);
		const deviceId = await ports.device.id();
		return ports.store.keepOutputTypes(request.projectId, {
			name: request.name,
			types: request.types,
			deviceId,
			at: ports.clock(),
		});
	};

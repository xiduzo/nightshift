import type { StepShapes } from "../domain/inferred";
import type { Clock, FlowStore, ProjectSpaces, ThisDevice } from "./ports";

export type KeepFlowShapesPorts = {
	store: Pick<FlowStore, "keepShapes">;
	projects: ProjectSpaces;
	device: ThisDevice;
	clock: Clock;
};

export const keepFlowShapes =
	(ports: KeepFlowShapesPorts) =>
	async (request: {
		projectId: string;
		name: string;
		node: { id: string; type: string };
		shapes: StepShapes;
	}): Promise<boolean> => {
		await ports.projects.spaceOf(request.projectId);
		const deviceId = await ports.device.id();
		return ports.store.keepShapes(request.projectId, {
			name: request.name,
			node: request.node,
			shapes: request.shapes,
			deviceId,
			at: ports.clock(),
		});
	};

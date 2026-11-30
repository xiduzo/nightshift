import type { FlowStore, ProjectSpaces } from "./ports";

export type DismissProjectFlowNoticePorts = {
	store: Pick<FlowStore, "dismissNotice">;
	projects: ProjectSpaces;
};

export const dismissProjectFlowNotice =
	(ports: DismissProjectFlowNoticePorts) =>
	async (request: { projectId: string; noticeId: string }): Promise<void> => {
		await ports.projects.spaceOf(request.projectId);
		await ports.store.dismissNotice(request.projectId, request.noticeId);
	};

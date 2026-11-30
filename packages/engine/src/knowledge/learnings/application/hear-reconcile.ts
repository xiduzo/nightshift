import type { KnowledgeReconciled } from "../../sync";
import { waitingKey } from "../domain/waiting";
import type { LearningsNotifications } from "./ports";

export type HearReconcilePorts = {
	notifications: LearningsNotifications;
	known: Map<string, string>;
};

export const hearReconcile =
	(ports: HearReconcilePorts) =>
	async ({
		projectId,
		spaceId,
		held,
		listed,
	}: KnowledgeReconciled): Promise<void> => {
		const before =
			ports.known.get(projectId) ?? waitingKey(Object.entries(held));
		const after = waitingKey(listed);
		ports.known.set(projectId, after);
		if (before === after) return;
		await ports.notifications
			.learningsChanged(spaceId, projectId)
			.catch((error: unknown) => {
				console.warn("The screens were not told of the learnings:", error);
			});
	};

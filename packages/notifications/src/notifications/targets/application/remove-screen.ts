import type { PersonActor } from "@nightshift/engine";
import { type PushTargetView, targetView } from "../domain/push-targets";
import type { Sessions, TargetStore } from "./ports";

export type RemoveScreenPorts = {
	targetStore: Pick<TargetStore, "remove">;
	sessions: Pick<Sessions, "end">;
};

export type RemoveScreen = { id: string };

export const removeScreen =
	(ports: RemoveScreenPorts) =>
	async (
		actor: PersonActor,
		request: RemoveScreen,
	): Promise<PushTargetView | null> => {
		const removed = await ports.targetStore.remove(actor.personId, request.id);
		if (!removed) return null;
		if (removed.kind === "expo" && removed.sessionId) {
			await ports.sessions.end(actor.personId, removed.sessionId);
		}
		return targetView(removed);
	};

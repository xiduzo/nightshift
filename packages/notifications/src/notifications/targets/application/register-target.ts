import {
	type PushTargetView,
	registerTargetSchema,
	type RegisterTarget as TargetInput,
	targetView,
} from "../domain/push-targets";
import type { TargetStore } from "./ports";

export type RegisterTargetPorts = {
	targetStore: Pick<TargetStore, "dropPhoneOfOthers" | "upsert">;
	clock: () => number;
	newId: () => string;
};

export type RegisterTarget = {
	personId: string;
	screen: TargetInput;
	sessionId: string | null;
};

export const registerTarget =
	(ports: RegisterTargetPorts) =>
	async (request: RegisterTarget): Promise<PushTargetView> => {
		const { personId, sessionId } = request;
		const screen = registerTargetSchema.parse(request.screen);
		const at = ports.clock();
		if (screen.kind === "expo") {
			await ports.targetStore.dropPhoneOfOthers(personId, screen.endpoint);
		}
		const kept = await ports.targetStore.upsert({
			id: ports.newId(),
			personId,
			kind: screen.kind,
			name: screen.name,
			platform: screen.platform,
			endpoint: screen.endpoint,
			keys: screen.keys,
			sessionId,
			at,
		});
		if (!kept)
			throw new Error(
				"Night Shift could not turn on notifications here. Try again.",
			);
		return targetView(kept);
	};

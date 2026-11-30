import type { PersonActor } from "@nightshift/engine";
import type {
	PushTargetView,
	RegisterTarget as TargetInput,
} from "../domain/push-targets";
import type { registerTarget } from "./register-target";

export type RegisterScreenPorts = {
	registerTarget: ReturnType<typeof registerTarget>;
};

export type RegisterScreen = { screen: TargetInput; sessionId: string | null };

export const registerScreen =
	(ports: RegisterScreenPorts) =>
	async (
		actor: PersonActor,
		request: RegisterScreen,
	): Promise<PushTargetView> =>
		ports.registerTarget({
			personId: actor.personId,
			screen: request.screen,
			sessionId: request.sessionId,
		});

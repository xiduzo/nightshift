import type { SecretUse, StepRun } from "../../../contract";

export type SecretPlace = {
	host: boolean;
};

export type SecretScopes = {
	personal: "read" | "host" | "offer";
	shared: StepRun | null;
};

export function secretScopes(use: SecretUse, at: SecretPlace): SecretScopes {
	return {
		personal: use.underOffer ? "offer" : at.host ? "host" : "read",
		shared: use.run ?? null,
	};
}

export const PERSONAL_ON_HOST =
	"Personal secrets do not work on the Host. Move it to the Space or the project.";

export function takenOverSecrets(at: SecretPlace): string {
	return secretScopes({}, at).personal === "read"
		? "Space and project secrets work there. Secrets saved only on another computer do not."
		: "Space and project secrets work there. Personal secrets and secrets saved on another computer do not.";
}

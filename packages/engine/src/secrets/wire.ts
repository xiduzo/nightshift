import { type EditAccess, type Edits, wireEdits } from "./edits";
import { type SecretSource, sourceOf, wireScopes } from "./scopes";
import { type Uses, wireUses } from "./uses";

export type Secrets = Uses &
	Edits & {
		secretSource(name: string): SecretSource;
		onSecretsChange(listener: () => void): () => void;
	};

export function wireSecrets(
	deps: Parameters<typeof wireScopes>[0] & EditAccess,
): Secrets {
	const scopes = wireScopes(deps);
	const { facts, known, env } = scopes;
	return {
		...wireUses(scopes),
		...wireEdits({
			...scopes,
			computerAccess: deps.computerAccess,
			access: deps.access,
		}),
		secretSource: (name) =>
			sourceOf(name, { personal: known.personal, saved: facts.saved(), env }),
		onSecretsChange(listener) {
			const stopSaved = facts.onSavedChange(listener);
			const stopPersonal = known.onPersonalChange(listener);
			return () => {
				stopSaved();
				stopPersonal();
			};
		},
	};
}

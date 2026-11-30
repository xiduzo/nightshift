import { createWorkHub } from "../work";
import { type KeepDeps, type SecretsDeps, wireSecrets } from "./wire";

export const KEY = "a-secrets-key-for-these-tests-0123456789";

export function secretsOf(
	deps: Partial<SecretsDeps> & Pick<KeepDeps, "db"> & Partial<KeepDeps>,
) {
	return wireSecrets({
		hostLinks: { home: async () => null },
		own: undefined,
		ownerId: "",
		...deps,
	}).keep({
		secretsKey: KEY,
		selfId: "",
		links: () => ({ get: () => undefined }),
		places: { spaceOf: async () => null, runPlace: async () => null },
		hostOf: async () => null,
		devices: { get: async () => null },
		work: createWorkHub(),
		offersInto: async () => false,
		...deps,
	});
}

import type { Database } from "@nightshift/db";
import { drizzlePersonalSecretStore } from "./adapters/out/drizzle-personal-secret-store";
import { drizzleProjectSecretStore } from "./adapters/out/drizzle-project-secret-store";
import { drizzleSpaceSecretStore } from "./adapters/out/drizzle-space-secret-store";
import { webcryptoSecretsCipher } from "./adapters/out/webcrypto-secrets-cipher";
import type {
	PersonalSecretStore,
	ProjectSecretStore,
	SpaceSecretStore,
} from "./application/ports";

export type KeptDeps = {
	db: Database;
	secretsKey: string;
	now?: () => number;
};

export type Kept = {
	personal: PersonalSecretStore;
	projects: ProjectSecretStore;
	spaces: SpaceSecretStore;
};

export function wireKept(deps: KeptDeps): Kept {
	const { db } = deps;
	const cipher = webcryptoSecretsCipher(deps.secretsKey);
	const at = deps.now ? { db, cipher, now: deps.now } : { db, cipher };
	return {
		personal: drizzlePersonalSecretStore(at),
		projects: drizzleProjectSecretStore(at),
		spaces: drizzleSpaceSecretStore(at),
	};
}

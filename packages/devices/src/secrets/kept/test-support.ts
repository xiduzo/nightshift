import { personalSecret } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { instant } from "@nightshift/time";
import { drizzlePersonalSecretStore } from "./adapters/out/drizzle-personal-secret-store";
import { drizzleProjectSecretStore } from "./adapters/out/drizzle-project-secret-store";
import { drizzleSpaceSecretStore } from "./adapters/out/drizzle-space-secret-store";
import { webcryptoSecretsCipher } from "./adapters/out/webcrypto-secrets-cipher";

export async function keptGround() {
	return {
		db: await migratedDb(),
		cipher: webcryptoSecretsCipher("a-secrets-key-for-these-tests-0123456789"),
	};
}

export async function keptStores() {
	const ground = { ...(await keptGround()), now: () => 7 };
	const { db } = ground;
	const personal = drizzlePersonalSecretStore(ground);
	return {
		personal,
		project: drizzleProjectSecretStore(ground),
		space: drizzleSpaceSecretStore(ground),
		async personalRows() {
			const rows = await db.select().from(personalSecret);
			return Promise.all(
				rows.map(async ({ ownerId, name, setAt, setBy }) => ({
					ownerId,
					name,
					value: (await personal.values(ownerId, [name]))[name],
					setAt: instant(setAt),
					setBy,
				})),
			);
		},
	};
}

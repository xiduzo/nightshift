import type { Database } from "@nightshift/db";
import { webPushKey } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import { generateVAPIDKeys } from "web-push";

export type VapidKeys = { publicKey: string; privateKey: string };

export type VapidKeyStore = {
	get(): Promise<VapidKeys>;
};

const ROW_ID = "vapid";

export function createVapidKeyStore(
	db: Database,
	generate: () => VapidKeys = generateVAPIDKeys,
): VapidKeyStore {
	let kept: Promise<VapidKeys> | null = null;

	async function read(): Promise<VapidKeys | null> {
		const [row] = await db
			.select({
				publicKey: webPushKey.publicKey,
				privateKey: webPushKey.privateKey,
			})
			.from(webPushKey)
			.where(eq(webPushKey.id, ROW_ID));
		return row ?? null;
	}

	async function load(): Promise<VapidKeys> {
		const saved = await read();
		if (saved) return saved;
		const fresh = generate();
		await db
			.insert(webPushKey)
			.values({ id: ROW_ID, ...fresh })
			.onConflictDoNothing();
		const pair = await read();
		if (!pair) throw new Error("The Web Push keys were not saved.");
		return pair;
	}

	return {
		get() {
			kept ??= load().catch((error) => {
				kept = null;
				throw error;
			});
			return kept;
		},
	};
}

import { join } from "node:path";
import type { Database } from "@nightshift/db";
import { hostLink } from "@nightshift/db/schema";
import { type KeyStoreKind, valueStore } from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import { asDate, instant, instantOrNull } from "@nightshift/time";
import { and, asc, eq, isNotNull, isNull, ne } from "drizzle-orm";

export type { KeyStoreKind } from "@nightshift/engine";

export type HostRole = "home" | "guest";

export type HostLink = {
	hostId: string;
	name: string;
	addresses: string[];
	certificate: string | null;
	fingerprint: string | null;
	role: HostRole;
	personId: string;
	keyStore: KeyStoreKind;
	createdAt: number;
	revokedAt: number | null;
};

export type HostLinks = {
	list(): Promise<HostLink[]>;
	get(hostId: string): Promise<HostLink | null>;
	home(): Promise<HostLink | null>;
	save(link: Omit<HostLink, "createdAt" | "revokedAt">): Promise<HostLink>;
	setAddresses(hostId: string, addresses: string[]): Promise<void>;
	revoked(hostId: string): Promise<void>;
};

export const SECOND_HOME =
	"This computer already has a home Host. Join this one as a guest, or remove the other one first.";

export function createHostLinks(db: Database): HostLinks {
	function toLink(row: typeof hostLink.$inferSelect): HostLink {
		return {
			hostId: row.hostId,
			name: row.name,
			addresses: parseAddresses(row.addresses),
			certificate: row.certificate,
			fingerprint: row.fingerprint,
			role: row.role,
			personId: row.personId,
			keyStore: row.keyStore,
			createdAt: instant(row.createdAt),
			revokedAt: instantOrNull(row.revokedAt),
		};
	}

	async function get(hostId: string) {
		const [row] = await db
			.select()
			.from(hostLink)
			.where(eq(hostLink.hostId, hostId));
		return row ? toLink(row) : null;
	}

	async function list() {
		const rows = await db
			.select()
			.from(hostLink)
			.orderBy(asc(hostLink.role), asc(hostLink.createdAt));
		return rows.map(toLink);
	}

	async function home() {
		return (await list()).find(isHomeHost) ?? null;
	}

	return {
		list,
		get,
		home,
		async save(link) {
			const other = link.role === "home" ? await home() : null;
			if (other && other.hostId !== link.hostId) {
				throw new Refusal("conflict", SECOND_HOME);
			}
			const values = {
				name: link.name,
				addresses: JSON.stringify(link.addresses),
				certificate: link.certificate,
				fingerprint: link.fingerprint,
				role: link.role,
				personId: link.personId,
				keyStore: link.keyStore,
				revokedAt: null,
			};
			const upsert = db
				.insert(hostLink)
				.values({ hostId: link.hostId, ...values })
				.onConflictDoUpdate({ target: hostLink.hostId, set: values });
			if (link.role === "home") {
				await db.batch([
					db
						.delete(hostLink)
						.where(
							and(
								eq(hostLink.role, "home"),
								ne(hostLink.hostId, link.hostId),
								isNotNull(hostLink.revokedAt),
							),
						),
					upsert,
				]);
			} else {
				await upsert;
			}
			const saved = await get(link.hostId);
			if (!saved) throw new Error("The link to the Host was not saved.");
			return saved;
		},
		async setAddresses(hostId, addresses) {
			const link = await get(hostId);
			if (!link) return;
			if (JSON.stringify(link.addresses) === JSON.stringify(addresses)) return;
			await db
				.update(hostLink)
				.set({ addresses: JSON.stringify(addresses) })
				.where(eq(hostLink.hostId, hostId));
		},
		async revoked(hostId) {
			await db
				.update(hostLink)
				.set({ revokedAt: asDate() })
				.where(and(eq(hostLink.hostId, hostId), isNull(hostLink.revokedAt)));
		},
	};
}

export function isHomeHost(
	link: Pick<HostLink, "role" | "revokedAt">,
): boolean {
	return link.role === "home" && link.revokedAt === null;
}

function parseAddresses(text: string): string[] {
	try {
		const value = JSON.parse(text);
		return Array.isArray(value)
			? value.filter((v): v is string => typeof v === "string")
			: [];
	} catch {
		return [];
	}
}

export type DeviceKeyStore = {
	readonly kind: KeyStoreKind;
	get(hostId: string): Promise<string | null>;
	set(hostId: string, key: string): Promise<void>;
	delete(hostId: string): Promise<void>;
};

const KEYCHAIN_SERVICE = "nightshift-device-keys";

export async function deviceKeyStore(options: {
	dataDir: string;
	deviceId: string;
	prefer?: KeyStoreKind;
}): Promise<DeviceKeyStore> {
	const store = await valueStore({
		service: KEYCHAIN_SERVICE,
		dir: join(options.dataDir, "device-keys"),
		prefer: options.prefer,
	});
	return store.kind === "keychain"
		? deviceKeysOf(store, options.deviceId)
		: store;
}

export function deviceKeysOf(
	store: DeviceKeyStore,
	deviceId: string,
): DeviceKeyStore {
	const own = (hostId: string) => `${deviceId}/${hostId}`;
	return {
		kind: store.kind,
		get: (hostId) => store.get(own(hostId)),
		set: (hostId, key) => store.set(own(hostId), key),
		delete: (hostId) => store.delete(own(hostId)),
	};
}

export type DevicePresence = Map<string, number>;

export type DeviceRow = {
	id: string;
	name: string;
	platform: string;
	homeHost: string | null;
	lastSeenAt: number | null;
	ownerId: string | null;
	dev: boolean;
	machine: string | null;
	self: boolean;
	createdAt: number;
	revokedAt: number | null;
};

export type PairedDevice = {
	id: string;
	name: string;
	dev?: boolean;
	platform: string;
	ownerId: string;
	homeHost: string | null;
	lastSeenAt: number | null;
	online: boolean;
	pairedAt: number;
	revokedAt: number | null;
};

export type JoinRow = {
	id: string;
	name: string;
	platform: string;
	ownerId: string;
	homeHost: string | null;
	machine?: string | undefined;
};

export function toPaired(
	row: DeviceRow,
	online: ReadonlyMap<string, number>,
): PairedDevice {
	return {
		id: row.id,
		name: row.name,
		...(row.dev ? { dev: true } : {}),
		platform: row.platform,
		ownerId: row.ownerId ?? "",
		homeHost: row.homeHost,
		lastSeenAt: row.lastSeenAt,
		online: online.has(row.id),
		pairedAt: row.createdAt,
		revokedAt: row.revokedAt,
	};
}

export function silentSince(
	online: ReadonlyMap<string, number>,
	cutoff: number,
): string[] {
	return [...online].flatMap(([id, at]) => (at > cutoff ? [] : [id]));
}

export async function spaceOfOwner(
	idOf: (personId: string) => Promise<string | null>,
	ownerId: string | null,
): Promise<string> {
	const found = await idOf(ownerId ?? "");
	if (found === null) throw new Error(NO_PERSONAL_SPACE);
	return found;
}

export const PAIR_WITH_ITSELF = "A computer cannot pair with itself.";
export const NOT_PAIRED = "This device is not paired with this computer.";
export const REMOVE_ACCESS_FIRST = "Remove the access of this device first.";
export const NO_PERSONAL_SPACE = "The Device's owner has no personal Space.";
export const NOT_RECORDED = "The Device was not recorded.";
export const NO_SELF_ROW = "This computer has no Device row yet.";
export const NO_SELF_SPACE = "This computer has no personal Space yet.";

import { DAY_MS } from "@nightshift/time";

export const DEVICE_KEY_PREFIX = "nsd_";

export const DEVICE_KEY_PERMISSIONS = {
	sync: ["pull", "push"],
	relay: ["serve"],
	archive: ["put", "get"],
} as const satisfies Record<string, readonly string[]>;

export type DeviceKeyPermission = keyof typeof DEVICE_KEY_PERMISSIONS;

export const DEFAULT_DEVICE_KEY_IDLE_DAYS = 30;

export const VERIFIED_MS = 60_000;

export type DeviceKeyAccess = {
	keyId: string;
	deviceId: string;
	personId: string;
	permissions: Record<string, string[]>;
};

export type StoredKey = {
	id: string;
	personId: string;
	enabled: boolean | null;
	expiresAt: number | null;
	permissions: Record<string, string[]>;
	deviceId: string | null;
};

export function isDeviceKey(token: string | null | undefined): boolean {
	return typeof token === "string" && token.startsWith(DEVICE_KEY_PREFIX);
}

export function bearerDeviceKey(headers: Headers): string | null {
	const match = /^Bearer\s+(\S+)$/i.exec(headers.get("authorization") ?? "");
	const token = match?.[1] ?? null;
	return isDeviceKey(token) ? token : null;
}

export function keyAllows(
	permissions: Record<string, string[]>,
	need: DeviceKeyPermission,
): boolean {
	const held = permissions[need] ?? [];
	return DEVICE_KEY_PERMISSIONS[need].every((action) => held.includes(action));
}

export function newKeyPermissions(): Record<string, string[]> {
	return Object.fromEntries(
		Object.entries(DEVICE_KEY_PERMISSIONS).map(([k, v]) => [k, [...v]]),
	);
}

export function keyName(deviceName: string): string {
	return deviceName.slice(0, 32) || "Device";
}

export function movedExpiry(
	expiresAt: number | null,
	now: number,
	idleMs: number,
): number | null {
	const next = now + idleMs;
	return expiresAt === null || next - expiresAt > DAY_MS ? next : null;
}

export type Verified = {
	access: DeviceKeyAccess;
	expiresAt: number | null;
	checkedAt: number;
};

export type VerifiedKeys = {
	fresh(hash: string, now: number): Verified | null;
	keep(hash: string, verified: Verified): void;
	drop(hash: string): void;
	dropDevice(deviceId: string): void;
};

export function createVerifiedKeys(): VerifiedKeys {
	const verified = new Map<string, Verified>();
	return {
		fresh(hash, now) {
			const kept = verified.get(hash);
			if (kept && now - kept.checkedAt < VERIFIED_MS) return kept;
			verified.delete(hash);
			return null;
		},
		keep: (hash, found) => {
			verified.set(hash, found);
		},
		drop: (hash) => {
			verified.delete(hash);
		},
		dropDevice(deviceId) {
			for (const [hash, found] of verified) {
				if (found.access.deviceId === deviceId) verified.delete(hash);
			}
		},
	};
}

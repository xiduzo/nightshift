export type Pending = {
	deviceId: string;
	name: string;
	platform: string;
	home: boolean;
	machine?: string;
	userCode: string;
	expiresAt: number;
};

export type PendingPairings = Map<string, Pending>;

export function normalizeUserCode(userCode: string): string {
	return userCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export function prunePending(pending: PendingPairings, now: number): void {
	for (const [code, item] of pending) {
		if (item.expiresAt < now) pending.delete(code);
	}
}

export function pendingByUserCode(
	pending: PendingPairings,
	userCode: string,
): Pending | undefined {
	const code = normalizeUserCode(userCode);
	for (const item of pending.values()) if (item.userCode === code) return item;
	return undefined;
}

export function createPendingPairings(
	pending?: PendingPairings,
): PendingPairings {
	return pending ?? new Map();
}

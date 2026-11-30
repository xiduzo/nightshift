import type { StoredKey } from "../domain/device-keys";

export type KeyStore = {
	find(hash: string): Promise<StoredKey | null>;
	idsOfDevice(deviceId: string): Promise<string[]>;
	remove(keyId: string): Promise<void>;
	removeAll(keyIds: string[]): Promise<void>;
	setExpiry(keyId: string, at: number): Promise<void>;
};

export type KeyIssuer = {
	create(key: {
		personId: string;
		name: string;
		deviceId: string;
		permissions: Record<string, string[]>;
		expiresIn: number;
	}): Promise<{ key: string; keyId: string }>;
};

import { defaultKeyHasher } from "@better-auth/api-key";
import type { Database } from "@nightshift/db";
import { now } from "@nightshift/time";
import type { Auth } from "../../auth";
import { betterAuthKeyIssuer } from "./adapters/out/better-auth-key-issuer";
import { drizzleKeyStore } from "./adapters/out/drizzle-key-store";
import { issueKey } from "./application/issue-key";
import { revokeKeys } from "./application/revoke-keys";
import { verifyKey } from "./application/verify-key";
import {
	createVerifiedKeys,
	DEFAULT_DEVICE_KEY_IDLE_DAYS,
	type DeviceKeyAccess,
	type DeviceKeyPermission,
} from "./domain/device-keys";

export type DeviceKeysDeps = {
	auth: Auth;
	db: Database;
	idleDays?: () => number;
};

export type DeviceKeys = {
	issue(input: {
		personId: string;
		deviceId: string;
		deviceName: string;
	}): Promise<{ key: string; keyId: string }>;
	verify(
		key: string,
		need?: DeviceKeyPermission,
	): Promise<DeviceKeyAccess | null>;
	revoke(deviceId: string): Promise<void>;
};

export function wireDeviceKeys(deps: DeviceKeysDeps): DeviceKeys {
	const ports = {
		keyStore: drizzleKeyStore(deps.db),
		keyIssuer: betterAuthKeyIssuer(deps.auth),
		verified: createVerifiedKeys(),
		hash: defaultKeyHasher,
		idleDays: () => deps.idleDays?.() ?? DEFAULT_DEVICE_KEY_IDLE_DAYS,
		now,
	};
	const revoke = revokeKeys(ports);
	const issue = issueKey({ ...ports, revokeKeys: revoke });
	const verify = verifyKey(ports);
	return {
		issue,
		verify: (key, need) => verify(need ? { key, need } : { key }),
		revoke: (deviceId) => revoke({ deviceId }),
	};
}

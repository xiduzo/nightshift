import type { PairingCode } from "../domain/pairing";

export type DeviceAuthorizations = {
	start(deviceId: string, scope: string): Promise<PairingCode>;
	poll(code: {
		deviceCode: string;
		deviceId: string;
	}): Promise<{ token: string } | { error: string | null }>;
	personOfToken(token: string): Promise<string | null>;
	forgetToken(token: string): Promise<void>;
	verify(
		headers: Headers,
		userCode: string,
	): Promise<{ status: string; clientId: string | null }>;
	approve(headers: Headers, userCode: string): Promise<void>;
	deny(headers: Headers, userCode: string): Promise<void>;
};

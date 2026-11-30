import { normalizeUserCode } from "../domain/pairing";
import type { DeviceAuthorizations } from "./ports";

export type DenyPairingPorts = {
	deviceAuthorizations: Pick<DeviceAuthorizations, "deny">;
};

export type DenyPairing = { headers: Headers; userCode: string };

export const denyPairing =
	(ports: DenyPairingPorts) =>
	async (request: DenyPairing): Promise<void> => {
		await ports.deviceAuthorizations.deny(
			request.headers,
			normalizeUserCode(request.userCode),
		);
	};

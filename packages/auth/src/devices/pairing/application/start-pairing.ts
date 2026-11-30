import { PAIRING_SCOPE, type PairingCode } from "../domain/pairing";
import type { DeviceAuthorizations } from "./ports";

export type StartPairingPorts = {
	deviceAuthorizations: Pick<DeviceAuthorizations, "start">;
};

export type StartPairing = { deviceId: string };

export const startPairing =
	(ports: StartPairingPorts) =>
	async (request: StartPairing): Promise<PairingCode> =>
		ports.deviceAuthorizations.start(request.deviceId, PAIRING_SCOPE);

import { normalizeUserCode } from "../domain/pairing";
import type { DeviceAuthorizations } from "./ports";

export type ApprovePairingPorts = {
	deviceAuthorizations: Pick<DeviceAuthorizations, "approve">;
};

export type ApprovePairing = { headers: Headers; userCode: string };

export const approvePairing =
	(ports: ApprovePairingPorts) =>
	async (request: ApprovePairing): Promise<void> => {
		await ports.deviceAuthorizations.approve(
			request.headers,
			normalizeUserCode(request.userCode),
		);
	};

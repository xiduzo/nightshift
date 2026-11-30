import type { Auth } from "../../auth";
import { betterAuthDeviceAuthorizations } from "./adapters/out/better-auth-device-authorizations";
import { approvePairing } from "./application/approve-pairing";
import { denyPairing } from "./application/deny-pairing";
import { redeemPairing } from "./application/redeem-pairing";
import { reviewPairing } from "./application/review-pairing";
import { startPairing } from "./application/start-pairing";

export type PairingDeps = {
	auth: Auth;
};

export type Pairing = {
	startPairing: ReturnType<typeof startPairing>;
	redeemPairing: ReturnType<typeof redeemPairing>;
	reviewPairing: ReturnType<typeof reviewPairing>;
	approvePairing: ReturnType<typeof approvePairing>;
	denyPairing: ReturnType<typeof denyPairing>;
};

export function wirePairing(deps: PairingDeps): Pairing {
	const ports = {
		deviceAuthorizations: betterAuthDeviceAuthorizations(deps.auth),
	};
	return {
		startPairing: startPairing(ports),
		redeemPairing: redeemPairing(ports),
		reviewPairing: reviewPairing(ports),
		approvePairing: approvePairing(ports),
		denyPairing: denyPairing(ports),
	};
}

import { Refusal } from "@nightshift/refusal";
import {
	NOT_YOURS,
	normalizeUserCode,
	type PairingReview,
} from "../domain/pairing";
import type { DeviceAuthorizations } from "./ports";

export type ReviewPairingPorts = {
	deviceAuthorizations: Pick<DeviceAuthorizations, "verify">;
};

export type ReviewPairing = { headers: Headers; userCode: string };

export const reviewPairing =
	(ports: ReviewPairingPorts) =>
	async (request: ReviewPairing): Promise<PairingReview> => {
		const code = normalizeUserCode(request.userCode);
		const review = await ports.deviceAuthorizations.verify(
			request.headers,
			code,
		);
		if (!review.clientId) throw new Refusal("forbidden", NOT_YOURS);
		return {
			userCode: code,
			status: review.status as PairingReview["status"],
			deviceId: review.clientId,
		};
	};

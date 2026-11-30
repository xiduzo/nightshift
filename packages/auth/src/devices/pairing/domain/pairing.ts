import { Refusal } from "@nightshift/refusal";

export const PAIRING_CODE_TTL = "15m";
export const PAIRING_POLL_INTERVAL = "2s";
export const PAIRING_SCOPE = "sync relay archive";

export type PairingCode = {
	deviceCode: string;
	userCode: string;
	expiresIn: number;
	interval: number;
};

export type PairingAnswer =
	| { status: "pending" }
	| { status: "slow-down" }
	| { status: "denied" }
	| { status: "expired" }
	| { status: "approved"; personId: string };

export type PairingReview = {
	userCode: string;
	status: "pending" | "approved" | "denied";
	deviceId: string;
};

export function normalizeUserCode(userCode: string): string {
	return userCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export const NOT_YOURS =
	"Another person has this code open. Ask them, or start the pairing again on the device.";

export function waitingAnswer(oauthError: string | null): PairingAnswer {
	switch (oauthError) {
		case "authorization_pending":
			return { status: "pending" };
		case "slow_down":
			return { status: "slow-down" };
		case "access_denied":
			return { status: "denied" };
		case "expired_token":
			return { status: "expired" };
		default:
			throw new Refusal(
				"invalid",
				"This pairing code is not valid. Start the pairing again.",
			);
	}
}

type PluginError = {
	status?: unknown;
	body?: { error?: unknown; error_description?: unknown };
};

export function oauthErrorOf(error: unknown): string | null {
	const body = (error as PluginError | null)?.body;
	return typeof body?.error === "string" ? body.error : null;
}

export function pairingRefusalOf(error: unknown): unknown {
	const status = (error as PluginError | null)?.status;
	if (status === "UNAUTHORIZED") {
		return new Refusal("signed-out", "Sign in to approve a device.");
	}
	if (status === "FORBIDDEN") return new Refusal("forbidden", NOT_YOURS);
	switch (oauthErrorOf(error)) {
		case "invalid_request": {
			const text = String((error as PluginError).body?.error_description ?? "");
			if (/processed/i.test(text)) {
				return new Refusal(
					"conflict",
					"Someone used this code already. Start the pairing again on the device.",
				);
			}
			if (/claimed/i.test(text)) {
				return new Refusal("invalid", "Enter the code first, then approve it.");
			}
			return new Refusal(
				"not-found",
				"No device waits with this code. Check the code and try again.",
			);
		}
		case "expired_token":
			return new Refusal(
				"conflict",
				"This code expired. Start the pairing again on the device.",
			);
		case "access_denied":
			return new Refusal("forbidden", NOT_YOURS);
		default:
			return error;
	}
}

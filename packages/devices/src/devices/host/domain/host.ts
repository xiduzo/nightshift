import { type OtherVersion, Refusal } from "@nightshift/refusal";
import { NOT_A_HOST } from "../../../contract";

export function requireHost(isHost: boolean): void {
	if (!isHost) throw new Refusal("unavailable", NOT_A_HOST);
}

export type PairingReviewView = {
	userCode: string;
	hostAdmin: boolean;
	home: boolean | null;
	status: "pending" | "approved" | "denied";
	device: { id: string; name: string | null; platform: string | null };
	fingerprint: string | null;
};

export type DeviceVersions = {
	said(deviceId: string, version: OtherVersion | null): void;
	of(deviceId: string): OtherVersion | null;
};

export function createDeviceVersions(): DeviceVersions {
	const others = new Map<string, OtherVersion>();
	return {
		said(deviceId, version) {
			if (version) others.set(deviceId, version);
			else others.delete(deviceId);
		},
		of: (deviceId) => others.get(deviceId) ?? null,
	};
}

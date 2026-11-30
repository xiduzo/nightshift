import type { ProfileRef } from "@nightshift/flows";

export function profileHere(
	name: string,
	devices: readonly {
		deviceId: string;
		thisDevice: boolean;
		profiles?: readonly { id: string; name: string; kind: "agent" | "model" }[];
	}[],
): ProfileRef | null {
	const here = devices.find((device) => device.thisDevice);
	const profile = here?.profiles?.find(
		(one) => one.kind === "agent" && one.name === name,
	);
	return here && profile
		? { device: here.deviceId, profile: profile.id }
		: null;
}

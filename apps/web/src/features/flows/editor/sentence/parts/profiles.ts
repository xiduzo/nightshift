import type { ProfileRef } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { runQueries } from "@/features/runs/flows-port";

export type ProfileOption = {
	ref: ProfileRef;
	name: string;
	device: string;
	thisDevice: boolean;
};

export function useProfileOptions(
	projectId: string,
	kind: "agent" | "model",
): ProfileOption[] {
	const devices = useQuery({
		...runQueries.devices(projectId),
		staleTime: 30_000,
		meta: { quietErrors: true },
	});
	return (devices.data ?? []).flatMap((device) =>
		(device.profiles ?? [])
			.filter((profile) => profile.kind === kind)
			.map((profile) => ({
				ref: { device: device.deviceId, profile: profile.id },
				name: profile.name,
				device: device.thisDevice ? "this computer" : device.name,
				thisDevice: device.thisDevice,
			})),
	);
}

export function refKey(ref: ProfileRef | undefined): string {
	return ref ? `${ref.device}/${ref.profile}` : "";
}

import type { ProfileRef } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { runQueries } from "@/features/runs/flows-port";

export type ProfileName = { name: string; where: string };

export function useProfileNames(
	projectId: string,
): (ref: ProfileRef) => ProfileName | undefined {
	const devices = useQuery({
		...runQueries.devices(projectId),
		staleTime: 30_000,
		meta: { quietErrors: true },
	});
	const data = devices.data;
	return useCallback(
		(ref) => {
			const device = data?.find((each) => each.deviceId === ref.device);
			if (!device) return undefined;
			const profile = device.profiles?.find((each) => each.id === ref.profile);
			return {
				name: profile?.name ?? ref.profile,
				where: device.thisDevice ? "this computer" : device.name,
			};
		},
		[data],
	);
}

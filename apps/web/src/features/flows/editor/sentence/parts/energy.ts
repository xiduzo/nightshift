import type { FlowNode, ProfileRef } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { profileQueries } from "@/features/agents";
import { runQueries } from "@/features/runs/flows-port";
import { type Energy, useEnergyOf } from "../../../assistant";

const quiet = { staleTime: 30_000, meta: { quietErrors: true } } as const;

export function useProfileEnergy(
	projectId: string,
): (ref: ProfileRef) => { energy: Energy | null; model: string | undefined } {
	const energyOf = useEnergyOf();
	const devices = useQuery({ ...runQueries.devices(projectId), ...quiet }).data;
	const agents = useQuery({ ...profileQueries.agents(), ...quiet }).data;
	const models = useQuery({ ...profileQueries.models(), ...quiet }).data;
	return useCallback(
		(ref) => {
			const device = devices?.find((each) => each.deviceId === ref.device);
			const mine = device?.thisDevice
				? [...(agents ?? []), ...(models ?? [])].find(
						(profile) => profile.id === ref.profile,
					)
				: undefined;
			const named = device?.profiles?.find((each) => each.id === ref.profile);
			const model = mine?.model;
			return { energy: energyOf(model ?? named?.name), model };
		},
		[energyOf, devices, agents, models],
	);
}

export function useNodeEnergy(
	projectId: string,
): (node: FlowNode) => Energy | null {
	const energyOf = useEnergyOf();
	const ofProfile = useProfileEnergy(projectId);
	return useCallback(
		(node) => {
			const own = "model" in node ? node.model : undefined;
			if (typeof own === "string") return energyOf(own);
			const ref = "profile" in node ? node.profile : undefined;
			return ref ? ofProfile(ref).energy : null;
		},
		[energyOf, ofProfile],
	);
}

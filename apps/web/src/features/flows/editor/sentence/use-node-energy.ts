import type { FlowNode } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { profileQueries } from "@/features/agents";
import { type Energy, useEnergyOf } from "../../assistant";
import { useProfileNames } from "./use-profile-names";

const quiet = { staleTime: 30_000, meta: { quietErrors: true } } as const;

export function useNodeEnergy(
	projectId: string,
): (node: FlowNode) => Energy | null {
	const energyOf = useEnergyOf();
	const names = useProfileNames(projectId);
	const agents = useQuery({ ...profileQueries.agents(), ...quiet }).data;
	const models = useQuery({ ...profileQueries.models(), ...quiet }).data;
	return useCallback(
		(node) => {
			const ref = "profile" in node ? node.profile : undefined;
			const own = "model" in node ? node.model : undefined;
			if (typeof own === "string") return energyOf(own);
			if (!ref) return null;
			const mine = [...(agents ?? []), ...(models ?? [])].find(
				(profile) => profile.id === ref.profile,
			);
			return energyOf(mine?.model ?? names(ref)?.name);
		},
		[energyOf, names, agents, models],
	);
}

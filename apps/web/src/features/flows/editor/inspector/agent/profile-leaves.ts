import { leafSentence, leafShort } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/shared/api";

export function useProfileLeaves(
	projectId: string,
	flowName: string,
	nodeId: string,
	profile: string | undefined,
) {
	const leaves =
		useQuery({
			...orpc.dashboard.profileEnergy.queryOptions({
				input: { projectId, flowName, nodeId, profile: profile ?? "" },
			}),
			enabled: profile !== undefined,
			staleTime: 5 * 60_000,
			meta: { quietErrors: true },
		}).data ?? [];
	const best = leaves.find((one) => one.leaf !== null);
	return {
		of: (other: string) => {
			const leaf = leaves.find((one) => one.profile === other)?.leaf;
			return leaf ? leafShort(leaf) : undefined;
		},
		best: best?.leaf ? leafSentence(best.profile, best.leaf) : undefined,
	};
}

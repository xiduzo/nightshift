import { leafSentence, leafShort } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { flowHealthQueries } from "../../../queries";

export function useProfileLeaves(
	projectId: string,
	flowName: string,
	nodeId: string,
	profile: string | undefined,
) {
	const leaves =
		useQuery({
			...flowHealthQueries.profileEnergy({
				projectId,
				flowName,
				nodeId,
				profile: profile ?? "",
			}),
			enabled: profile !== undefined,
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

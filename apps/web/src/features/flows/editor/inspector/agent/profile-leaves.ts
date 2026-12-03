import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/shared/api";

const RUNS_FOR_A_LEAF = 5;

type Leaf = { short: string; sentence: string; saves: number };

export function useProfileLeaves(
	projectId: string,
	flowName: string,
	nodeId: string,
	current: string | undefined,
) {
	const stats =
		useQuery({
			...orpc.dashboard.profileEnergy.queryOptions({
				input: { projectId, flowName, nodeId },
			}),
			staleTime: 5 * 60_000,
			meta: { quietErrors: true },
		}).data ?? [];
	const now = stats.find((one) => one.profile === current);
	const leaves = new Map<string, Leaf>();
	if (now && now.runs >= RUNS_FOR_A_LEAF && now.usualWh !== null) {
		for (const other of stats) {
			if (
				other.profile === current ||
				other.runs < RUNS_FOR_A_LEAF ||
				other.usualWh === null ||
				other.usualWh >= now.usualWh ||
				other.good / other.runs < now.good / now.runs
			) {
				continue;
			}
			const saves = Math.round((1 - other.usualWh / now.usualWh) * 100);
			if (saves < 1) continue;
			leaves.set(other.profile, {
				saves,
				short: `leaf, ≈ ${saves}% less energy`,
				sentence: `Leaf: ${other.profile} used ≈ ${saves}% less energy on this step, and did well in ${other.good} of ${other.runs} runs.`,
			});
		}
	}
	const best = [...leaves.values()].sort((a, b) => b.saves - a.saves)[0];
	return { of: (profile: string) => leaves.get(profile), best };
}

import type { Flow } from "@nightshift/flows";
import { useMemo } from "react";
import {
	MetroMap,
	type MetroTraffic,
	stepState,
	stepStateStyle,
} from "@/features/flows";
import type { RunStatus, StepSummary } from "@/shared/api";

export function RunMap({
	flow,
	steps,
	runStatus,
	traversals,
	selectedNodeId,
	onSelectNode,
}: {
	flow: Flow;
	steps: StepSummary[];
	runStatus: RunStatus;
	traversals: Record<string, number>;
	selectedNodeId: string | null;
	onSelectNode: (nodeId: string) => void;
}) {
	const traffic = useMemo<MetroTraffic>(
		() => ({ edges: new Map(Object.entries(traversals)) }),
		[traversals],
	);

	const marks = useMemo(() => {
		const latest = new Map<string, StepSummary>();
		for (const step of steps) latest.set(step.nodeId, step);
		return new Map(
			[...latest].map(([nodeId, step]) => {
				const {
					label,
					icon: Icon,
					text,
				} = stepStateStyle(stepState(step, runStatus));
				return [
					nodeId,
					<Icon key={nodeId} role="img" aria-label={label} className={text} />,
				] as const;
			}),
		);
	}, [steps, runStatus]);

	return (
		<MetroMap
			flow={flow}
			traffic={traffic}
			selected={selectedNodeId}
			onSelect={onSelectNode}
			marks={marks}
		/>
	);
}

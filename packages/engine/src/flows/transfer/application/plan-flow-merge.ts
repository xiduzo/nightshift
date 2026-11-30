import type { FlowMergePlan, FlowMerges } from "../../store";

export type PlanFlowMergePorts = {
	merges: Pick<FlowMerges, "planMerge">;
};

export const planFlowMerge =
	(ports: PlanFlowMergePorts) =>
	(request: {
		source: string;
		destination: string;
		persons?: Readonly<Record<string, string>>;
	}): Promise<FlowMergePlan> =>
		ports.merges.planMerge(
			request.source,
			request.destination,
			request.persons ?? {},
		);

import type { Access } from "../../access";
import type { FlowMerges, ProjectFlows } from "../store";
import { copyFlow } from "./application/copy-flow";
import { exportFlow } from "./application/export-flow";
import { importFlow } from "./application/import-flow";
import { importStarters } from "./application/import-starters";
import { mergeFlows } from "./application/merge-flows";
import { planFlowMerge } from "./application/plan-flow-merge";
import type { Clock, FlowUsage, SpaceProjects } from "./application/ports";

export type FlowTransfer = ReturnType<typeof wireTransfer>;

export function wireTransfer(deps: {
	access: Pick<Access, "openSpace">;
	clock: Clock;
	merges: FlowMerges;
	projects: SpaceProjects;
	flows: Pick<ProjectFlows, "flows" | "save">;
	usage?: FlowUsage | undefined;
}) {
	const { projects, flows, usage } = deps;
	const people = {
		access: deps.access,
		projects,
		flows,
		...(usage ? { usage } : {}),
	};
	return {
		exportFlow: exportFlow({ access: deps.access, projects, flows }),
		importFlow: importFlow(people),
		importStarters: importStarters(people),
		copyFlow: copyFlow({
			access: deps.access,
			projects,
			flows,
			...(usage ? { usage } : {}),
		}),
		planFlowMerge: planFlowMerge({ merges: deps.merges }),
		mergeFlows: mergeFlows({ merges: deps.merges, clock: deps.clock }),
	};
}

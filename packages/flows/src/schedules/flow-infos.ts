import { type FlowSources, loadFlowSources } from "../validate";
import type { ScheduleFlowInfo } from "./schedules";

export function scheduleFlowInfos(
	sources: FlowSources,
): Record<string, ScheduleFlowInfo | null> {
	const infos: Record<string, ScheduleFlowInfo | null> = {};
	for (const { name, flow, issues } of loadFlowSources(sources)) {
		infos[name] = flow
			? {
					inputs: flow.inputs,
					errorCount: issues.filter((i) => i.severity === "error").length,
				}
			: null;
	}
	return infos;
}

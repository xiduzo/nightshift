import { Refusal } from "@nightshift/refusal";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import type { UsageMoment } from "../../../../usage";
import type { FlowMergePlan, FlowMerges } from "../../../store";
import { inMemoryFlows } from "../../../store/adapters/out/in-memory-flows";
import type { Clock, FlowUsage, SpaceProjects } from "../../application/ports";

export type InMemoryDocumentMerges = FlowMerges & {
	plan: FlowMergePlan;
	calls: { verb: string; source: string; destination: string; with: unknown }[];
};

export function inMemoryDocumentMerges(): InMemoryDocumentMerges {
	const merges: InMemoryDocumentMerges = {
		plan: { flows: {}, schedules: {} },
		calls: [],
		async planMerge(source, destination, persons) {
			merges.calls.push({ verb: "plan", source, destination, with: persons });
			return merges.plan;
		},
		async merge(source, destination, merge) {
			merges.calls.push({ verb: "merge", source, destination, with: merge });
			return merges.plan;
		},
	};
	return merges;
}

export function inMemoryClock(at: number): Clock {
	return () => at;
}

export type InMemorySpaceProjects = SpaceProjects & {
	checked: { projectId: string; spaceId: string }[];
};

export function inMemorySpaceProjects(
	spaces: Record<string, string>,
): InMemorySpaceProjects {
	const projects: InMemorySpaceProjects = {
		checked: [],
		async inSpace(projectId, spaceId) {
			projects.checked.push({ projectId, spaceId });
			if (spaces[projectId] !== spaceId) {
				throw new Refusal("not-found", "This project does not exist.");
			}
		},
	};
	return projects;
}

export type InMemoryFlowUsage = FlowUsage & { notes: UsageMoment[] };

export function inMemoryFlowUsage(): InMemoryFlowUsage {
	const usage: InMemoryFlowUsage = {
		notes: [],
		note(moment) {
			usage.notes.push(moment);
		},
	};
	return usage;
}

export function inMemoryTransferPorts() {
	const access = inMemoryAccess();
	access.members.join("space", "ada", "member");
	access.members.join("elsewhere", "ada", "member");
	const spaces = { project: "space", other: "space" };
	return {
		access,
		clock: inMemoryClock(1000),
		projects: inMemorySpaceProjects(spaces),
		flows: inMemoryFlows(spaces),
		usage: inMemoryFlowUsage(),
		merges: inMemoryDocumentMerges(),
	};
}

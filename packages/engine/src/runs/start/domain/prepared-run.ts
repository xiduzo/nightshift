import type { Flow, FlowNode } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { StartRunInput } from "../../../contract";
import type { PlannedNodes, Works } from "./service-devices";

export const NO_BRANCHES =
	"A project without a folder has no branches. Leave Start from empty.";

const TITLE_MAX_CHARS = 80;
const QUICK_RUN_TITLE = "Quick run";

export function quickRunTitle(flow: Flow): string {
	const agent = flow.nodes.find((n) => n.type === "agent");
	const text = (agent?.prompt ?? "").replace(/\s+/g, " ").trim();
	if (!text) return QUICK_RUN_TITLE;
	if (text.length <= TITLE_MAX_CHARS) return text;
	return `${text.slice(0, TITLE_MAX_CHARS - 1).trimEnd()}…`;
}

function listOf(names: readonly string[]): string {
	if (names.length <= 1) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function runFolderNotes(
	groups: PlannedNodes["groups"],
	works: Works,
): string[] {
	const names = new Map<string, string>();
	for (const { at, nodes } of groups) {
		if (nodes.some((n) => works(n) === "worktree")) {
			names.set(at.id, at.name);
		}
	}
	if (names.size < 2) return [];
	return [
		`The steps of this run work in folders on ${listOf([...names.values()])}. Each device has its own folder, so the files of one are not on the other.`,
	];
}

export function refuseBaseOfRunFolder(
	input: Pick<StartRunInput, "baseRef">,
	runFolder: boolean,
): void {
	if (runFolder && input.baseRef !== undefined) {
		throw new Refusal("invalid", NO_BRANCHES);
	}
}

export function refuseDevice(
	group: {
		at: { name: string; hasClone: boolean };
		nodes: readonly FlowNode[];
	},
	misfit: string | null,
	works: Works,
): void {
	if (misfit !== null) throw new Refusal("conflict", misfit);
	const worker = group.nodes.find((n) => works(n) === "worktree");
	if (worker && !group.at.hasClone) {
		throw new Refusal(
			"conflict",
			`The flow runs node "${worker.id}" on ${group.at.name}, but that device does not have this project. Add its folder there first.`,
		);
	}
}

export type PreparedRun<I> = {
	flow: Flow;
	flowName: string | null;
	flowRevision: string | null;
	calledFlows: Record<string, Flow>;
	calledFlowRevisions: Record<string, string>;
	inputs: I;
	title: string;
	stopAt: number | null;
	notes: string[];
};

export function preparedRun<I extends Record<string, unknown>>(
	input: Pick<StartRunInput, "stopAt" | "inputs">,
	planned: PlannedNodes & {
		flowName: string | null;
		flowRevision: string | null;
		calledFlowRevisions: Record<string, string>;
	},
	facts: {
		now: number;
		runFolder: boolean;
		works: Works;
		resolve(
			declared: NonNullable<Flow["inputs"]>,
			given: StartRunInput["inputs"],
		): I;
	},
): PreparedRun<I> {
	const { flow, flowName, flowRevision, calledFlows, calledFlowRevisions } =
		planned;
	if (input.stopAt !== undefined && input.stopAt <= facts.now) {
		throw new Refusal("invalid", "The stop time has passed already.");
	}
	const inputs = facts.resolve(flow.inputs ?? [], input.inputs);
	const textInputs = (flow.inputs ?? []).flatMap((def) => {
		const value = inputs[def.name];
		return (def.type ?? "text") === "text" &&
			typeof value === "string" &&
			value !== ""
			? [`${def.name} ${value}`]
			: [];
	});
	const title = flowName
		? [flowName, ...textInputs].join(" · ").slice(0, 120)
		: quickRunTitle(flow);
	return {
		flow,
		flowName,
		flowRevision,
		calledFlows,
		calledFlowRevisions,
		inputs,
		title,
		stopAt: input.stopAt ?? null,
		notes: facts.runFolder ? runFolderNotes(planned.groups, facts.works) : [],
	};
}

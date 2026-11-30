import { messageOf } from "@nightshift/client";
import {
	type Flow,
	type FlowSection,
	flowNameSchema,
	planSubflowFromSection,
	type SubflowBlocker,
	type SubflowChange,
	type SubflowPlan,
} from "@nightshift/flows";

export type ReadySubflowPlan = Extract<SubflowPlan, { ok: true }>;

const NAME_MAX = 60;

export function subflowNameFor(
	section: Pick<FlowSection, "id" | "label">,
	taken: readonly string[],
): string {
	const slug = (text: string) =>
		text
			.toLowerCase()
			.normalize("NFKD")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, NAME_MAX)
			.replace(/-+$/, "");
	const base = slug(section.label) || slug(section.id) || "subflow";
	const used = new Set(taken);
	let name = base;
	for (let n = 2; used.has(name); n++) {
		const suffix = `-${n}`;
		name = `${base.slice(0, NAME_MAX - suffix.length).replace(/-+$/, "")}${suffix}`;
	}
	return name;
}

export function projectFlowNames(
	flows: Readonly<Record<string, Flow | null>>,
	own: string,
): string[] {
	return [...new Set([...Object.keys(flows), own])];
}

export type SubflowDialogPlan = {
	nameProblem: SubflowBlocker | null;
	blockers: SubflowBlocker[];
	ready: ReadySubflowPlan | null;
	preview: ReadySubflowPlan | null;
};

const isNameProblem = (blocker: SubflowBlocker) =>
	blocker.code === "name-not-valid" || blocker.code === "name-taken";

export function planSubflowDialog(
	draft: Flow,
	sectionId: string,
	name: string,
	{
		flows,
		flowName,
	}: { flows: Readonly<Record<string, Flow | null>>; flowName: string },
): SubflowDialogPlan {
	const existingFlowNames = projectFlowNames(flows, flowName);
	const plan = (as: string) =>
		planSubflowFromSection(draft, sectionId, {
			name: as,
			existingFlowNames,
			flows,
			flowName,
		});
	const typed = plan(name);
	if (typed.ok)
		return { nameProblem: null, blockers: [], ready: typed, preview: typed };
	const nameProblem = typed.blockers.find(isNameProblem) ?? null;
	if (nameProblem === null)
		return {
			nameProblem,
			blockers: typed.blockers,
			ready: null,
			preview: null,
		};

	const section = draft.sections?.find((s) => s.id === sectionId);
	if (!section)
		return {
			nameProblem,
			blockers: typed.blockers,
			ready: null,
			preview: null,
		};
	const free = plan(subflowNameFor(section, existingFlowNames));
	if (free.ok) return { nameProblem, blockers: [], ready: null, preview: free };
	return {
		nameProblem,
		blockers: free.blockers.filter(
			(blocker) => !isNameProblem(blocker) && blocker.code !== "calls-new-flow",
		),
		ready: null,
		preview: null,
	};
}

export type SubflowChangeGroups = {
	differs: SubflowChange[];
	moves: SubflowChange[];
	inputs: SubflowChange[];
	outputs: SubflowChange[];
	exits: SubflowChange[];
};

export function groupSubflowChanges(
	changes: readonly SubflowChange[],
): SubflowChangeGroups {
	const groups: SubflowChangeGroups = {
		differs: [],
		moves: [],
		inputs: [],
		outputs: [],
		exits: [],
	};
	for (const change of changes) groups[groupOf(change)].push(change);
	return groups;
}

function groupOf(change: SubflowChange): keyof SubflowChangeGroups {
	switch (change.code) {
		case "restarts-on-resume":
		case "reads-earlier-pass":
		case "visit-per-call":
		case "loop-limit-per-call":
		case "session-per-call":
			return "differs";
		case "nodes-moved":
		case "call-added":
		case "start-moved":
		case "section-removed":
			return "moves";
		case "input-added":
			return "inputs";
		case "output-added":
		case "variable-written-back":
			return "outputs";
		case "exit-added":
		case "decision-added":
		case "ends-inside":
			return "exits";
	}
}

export type SubflowMade = {
	name: string;
	caller: Flow;
	callNode: string;
};

export type MadeSubflow =
	| ({ ok: true } & SubflowMade)
	| { ok: false; message: string };

export function plannedName(plan: ReadySubflowPlan): string {
	const call = plan.caller.nodes.find((node) => node.id === plan.callNode);
	return call?.type === "call" ? call.flow : "";
}

export async function makeSubflow(
	plan: ReadySubflowPlan,
	create: (name: string, flow: Flow) => Promise<unknown>,
): Promise<MadeSubflow> {
	const name = plannedName(plan);
	if (!flowNameSchema.safeParse(name).success)
		return { ok: false, message: "The name is not valid." };
	try {
		await create(name, plan.subflow);
	} catch (error) {
		return {
			ok: false,
			message: messageOf(error),
		};
	}
	return { ok: true, name, caller: plan.caller, callNode: plan.callNode };
}

import {
	DECISION_LABEL,
	type DecidedBy,
	type EndStatus,
	type FlowNode,
	type FlowNodeType,
	type NewNodeKind,
	NODE_FAMILY,
	NODE_TYPE_LABEL,
	type NodeFamily,
	type ValueBy,
} from "@nightshift/flows";
import {
	ArrowRightLeftIcon,
	BotIcon,
	BracesIcon,
	DiffIcon,
	FlagIcon,
	GlobeIcon,
	HandIcon,
	HourglassIcon,
	LockIcon,
	type LucideIcon,
	MergeIcon,
	PlugIcon,
	RepeatIcon,
	ServerIcon,
	SparklesIcon,
	SplitIcon,
	SquareFunctionIcon,
	SquareTerminalIcon,
	VariableIcon,
} from "lucide-react";

type NodeMeta = { label: string; icon: LucideIcon; blurb: string };

export const NODE_TYPE: Record<FlowNodeType, NodeMeta> = {
	agent: {
		label: NODE_TYPE_LABEL.agent,
		icon: BotIcon,
		blurb: "An agent works on a task.",
	},
	command: {
		label: NODE_TYPE_LABEL.command,
		icon: SquareTerminalIcon,
		blurb: "Runs a shell command.",
	},
	decision: {
		label: NODE_TYPE_LABEL.decision,
		icon: SplitIcon,
		blurb: "Picks one of its options: you, a rule, or a model.",
	},
	call: {
		label: NODE_TYPE_LABEL.call,
		icon: SquareFunctionIcon,
		blurb: "Runs another flow once, or once per item in a list.",
	},
	value: {
		label: NODE_TYPE_LABEL.value,
		icon: VariableIcon,
		blurb: "Makes a value from a rule, a model, or you.",
	},
	wait: {
		label: NODE_TYPE_LABEL.wait,
		icon: HourglassIcon,
		blurb: "Waits for a time, a command to pass, a signal, or a URL.",
	},
	tool: {
		label: NODE_TYPE_LABEL.tool,
		icon: PlugIcon,
		blurb: "Calls one tool of a connection.",
	},
	end: {
		label: NODE_TYPE_LABEL.end,
		icon: FlagIcon,
		blurb: "Ends the run with a result and one line for you.",
	},
	join: {
		label: NODE_TYPE_LABEL.join,
		icon: MergeIcon,
		blurb: "Waits for branches that run at once, then continues.",
	},
	lease: {
		label: NODE_TYPE_LABEL.lease,
		icon: LockIcon,
		blurb: "Lets one run at a time do the next steps.",
	},
	service: {
		label: NODE_TYPE_LABEL.service,
		icon: ServerIcon,
		blurb: "Starts a stack or server for the next steps, and stops it after.",
	},
	"since-last-run": {
		label: NODE_TYPE_LABEL["since-last-run"],
		icon: DiffIcon,
		blurb: "Finds what is new or changed since the last run.",
	},
	convert: {
		label: NODE_TYPE_LABEL.convert,
		icon: ArrowRightLeftIcon,
		blurb:
			"Turns CSV, YAML, XML, a feed or a Markdown table into JSON, and back.",
	},
	"web-request": {
		label: NODE_TYPE_LABEL["web-request"],
		icon: GlobeIcon,
		blurb: "Sends one request to a web address and reads the answer.",
	},
};

export const DECISION_KIND: Record<DecidedBy, NodeMeta> = {
	person: {
		label: DECISION_LABEL.person,
		icon: HandIcon,
		blurb: "Waits for you to pick one of its options.",
	},
	rule: {
		label: DECISION_LABEL.rule,
		icon: SplitIcon,
		blurb: "Takes the first option whose rule holds.",
	},
	model: {
		label: DECISION_LABEL.model,
		icon: SparklesIcon,
		blurb: "A model picks one of its options.",
	},
};

export function nodeMeta(node: FlowNode): NodeMeta {
	return node.type === "decision"
		? DECISION_KIND[node.by]
		: NODE_TYPE[node.type];
}

export type PaletteItem = Exclude<NewNodeKind, "decision">;

export function paletteMeta(item: PaletteItem): NodeMeta {
	if (item === "gate") return DECISION_KIND.person;
	if (item === "branch") return DECISION_KIND.rule;
	return NODE_TYPE[item];
}

export function nodeFamily(node: FlowNode): NodeFamily {
	return NODE_FAMILY[node.type];
}

export const FAMILY_TINT: Record<NodeFamily, string> = {
	do: "var(--family-do)",
	decide: "var(--family-decide)",
	shape: "var(--family-shape)",
	hold: "var(--family-hold)",
	compose: "var(--family-compose)",
};

export const FAMILY_TILE: Record<NodeFamily, string> = {
	do: "bg-family-do/15 text-family-do dark:bg-family-do/15",
	decide: "bg-family-decide/15 text-family-decide dark:bg-family-decide/15",
	shape: "bg-family-shape/15 text-family-shape dark:bg-family-shape/15",
	hold: "bg-family-hold/15 text-family-hold dark:bg-family-hold/15",
	compose: "bg-family-compose/15 text-family-compose dark:bg-family-compose/15",
};

export const END_STATUS_LABEL: Record<EndStatus, string> = {
	done: "Done",
	"nothing-to-do": "Nothing to do",
	failed: "Failed",
};

export const CALL_EACH_ICON: LucideIcon = RepeatIcon;

export const DECIDED_BY_ICON: Record<DecidedBy, LucideIcon> = {
	person: HandIcon,
	rule: SplitIcon,
	model: SparklesIcon,
};

export const VALUE_BY_ICON: Record<ValueBy, LucideIcon> = {
	rule: BracesIcon,
	model: SparklesIcon,
	person: HandIcon,
};

export function hasCost(step: {
	nodeType: FlowNodeType;
	gate: unknown | null;
	costUsd: number;
	costMissing: number;
}): boolean {
	return (
		step.nodeType === "agent" ||
		(step.nodeType === "decision" &&
			step.gate === null &&
			(step.costUsd > 0 || step.costMissing > 0)) ||
		(step.nodeType === "value" && (step.costUsd > 0 || step.costMissing > 0))
	);
}

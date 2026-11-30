import type { z } from "zod";
import type { NodeCheck, NodeText } from "../base";
import type { AgentHarnessName, permissionModeSchema } from "../harness";
import type { DeciderName } from "../profile";
import type { OutcomeColor } from "./outcomes";

export const NODE_FAMILIES = [
	"do",
	"decide",
	"shape",
	"hold",
	"compose",
] as const;
export type NodeFamily = (typeof NODE_FAMILIES)[number];

export const NODE_FAMILY_LABEL = {
	do: "Do",
	decide: "Decide",
	shape: "Shape",
	hold: "Hold",
	compose: "Compose",
} as const satisfies Record<NodeFamily, string>;

export type BuiltInOutcome =
	| "pass"
	| "fail"
	| "needs-input"
	| "done"
	| "halted"
	| "timeout"
	| "error"
	| "stopped"
	| "interrupted";

export type KnownText = (template: string) => string | null;

export type Position = { x: number; y: number };

export type NodeDefaults = {
	agentHarness?: AgentHarnessName | undefined;
	agentModel?: string;
	agentPermissionMode?: z.infer<typeof permissionModeSchema> | undefined;
	decisionDecider?: DeciderName | undefined;
};

export type NewNode<N> = {
	id: string;
	takes: "nothing" | "value";
	create: (id: string, position: Position, defaults: NodeDefaults) => N;
};

export type TakenValue = {
	ref: string;
	list: string;
	path: string;
};

export const EXAMPLE_DEVICE = "8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f";

export type NodeDefinition<N extends { type: string }, I> = {
	type: N["type"];
	label: string;
	family: NodeFamily;
	standsIn: boolean;
	outcomes: (node: N) => readonly string[];
	outcomeColor: (node: N, outcome: string) => OutcomeColor | undefined;
	outputFields: readonly string[];
	check: (node: N, check: NodeCheck) => void;
	texts: readonly NodeText[];
	plain: readonly string[];
	secrets: (node: N, known: KnownText) => readonly string[];
	endsFlow: (node: N, outcome: string) => boolean;
	endedLabel: (node: N, outcome: string) => string;
	touchesDevice: (node: N) => boolean;
	typedOutputField: (node: N) => string | null;
	mainOutputField: (node: N) => string;
	newNodes: Readonly<Record<string, NewNode<N>>>;
	takeValue: (node: N, value: TakenValue) => N;
	sample: I;
};

export const noOwnColors = (): OutcomeColor | undefined => undefined;

export const noSecrets = (): readonly string[] => [];

export const endsOnPass = (_node: unknown, outcome: string): boolean =>
	outcome === "pass";

export const noEndedLabel = (): string => "";

export const takesNoValue = <N>(node: N): N => node;

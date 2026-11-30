import type { Flow, FlowInputDef, FlowNodeType } from "../flow";

export type FlowIssue = {
	severity: "error" | "warning";
	message: string;
	nodeId?: string;
	edgeId?: string;
	sectionId?: string;
};

export type ValidateOptions = {
	flows?: Readonly<Record<string, Flow | null>>;
	name?: string;
};

export type At = Pick<FlowIssue, "nodeId" | "edgeId" | "sectionId">;
export type Report = (message: string, at: At) => void;

export type FlowFile = {
	name: string;
	path: string;
};

export type FlowListItem = FlowFile & {
	description: string | null;
	nodeCount: number | null;
	errorCount: number;
	inputs: FlowInputDef[];
	callers: string[];
	devices: FlowDevices;
	nodeTypes: { type: FlowNodeType; count: number }[];
	gateCount: number;
	signals: string[];
};

export type FlowDevices = {
	ids: string[];
};

export type LoadedFlow = FlowFile & {
	flow: Flow | null;
	flowUnread?: FlowUnread;
	issues: FlowIssue[];
};

export type FlowUnread = "older" | "newer" | "invalid";

export type ProjectFlowMap = Readonly<Record<string, Flow | null>>;

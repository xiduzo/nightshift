import type { Flow, FlowInputDef } from "../../flow";
import type { SectionProblem } from "../../sections";
import type { FlowIssue } from "../../validate";

export type SubflowOptions = {
	name: string;
	existingFlowNames: readonly string[];
	flows?: Readonly<Record<string, Flow | null>>;
	flowName?: string;
};

export type SubflowReader = { node: string } | { output: string };

export type SubflowInputSource =
	| { kind: "node"; node: string; field: string }
	| { kind: "input"; input: string }
	| { kind: "run"; field: "flow" | "base_branch" | "index" }
	| { kind: "variable"; variable: string };

export type SubflowChange =
	| { kind: "info"; code: "nodes-moved"; nodes: string[]; entry: string }
	| { kind: "info"; code: "call-added"; node: string; flow: string }
	| { kind: "info"; code: "start-moved"; from: string; to: string }
	| {
			kind: "info";
			code: "input-added";
			input: string;
			type: FlowInputDef["type"];
			source: SubflowInputSource;
			readBy: string[];
	  }
	| {
			kind: "info";
			code: "output-added";
			output: string;
			node: string;
			field: string;
			readBy: SubflowReader[];
	  }
	| {
			kind: "info";
			code: "variable-written-back";
			variable: string;
			output: string;
			writtenBy: string[];
	  }
	| {
			kind: "info";
			code: "exit-added";
			label: string;
			from: string;
			outcome: string;
			to: string[];
			endNode: string | null;
	  }
	| { kind: "info"; code: "decision-added"; node: string; options: string[] }
	| {
			kind: "info";
			code: "ends-inside";
			ends: { node: string; outcome: string; option: string | null }[];
	  }
	| { kind: "info"; code: "section-removed"; section: string }
	| { kind: "differs"; code: "restarts-on-resume" }
	| {
			kind: "differs";
			code: "reads-earlier-pass";
			reads: { node: string; reads: string }[];
	  }
	| {
			kind: "differs";
			code: "visit-per-call";
			reads: { node: string; reads: string }[];
	  }
	| { kind: "differs"; code: "loop-limit-per-call"; edges: string[] }
	| { kind: "differs"; code: "session-per-call"; nodes: string[] };

export type SubflowBlocker =
	| { code: "section-not-found"; section: string }
	| { code: "name-not-valid"; name: string }
	| { code: "name-taken"; name: string }
	| { code: "section-not-valid"; problems: SectionProblem[] }
	| { code: "flow-not-valid"; errors: number }
	| { code: "stopped-edge"; nodes: string[] }
	| { code: "calls-new-flow"; nodes: string[] }
	| { code: "end-node"; nodes: string[] }
	| { code: "mixed-exit"; from: string; outcome: string; edges: string[] }
	| { code: "rule-reads-outside"; node: string; names: string[] }
	| { code: "rule-reads-inside"; node: string; names: string[] }
	| { code: "loop-without-limit"; edges: string[] }
	| {
			code: "result-not-valid";
			flow: "caller" | "subflow";
			issues: FlowIssue[];
	  };

export type SubflowPlan =
	| {
			ok: true;
			subflow: Flow;
			caller: Flow;
			callNode: string;
			decisionNode: string | null;
			changes: SubflowChange[];
	  }
	| { ok: false; blockers: SubflowBlocker[] };

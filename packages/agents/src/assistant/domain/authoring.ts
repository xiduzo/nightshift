import {
	diffFlows,
	type Flow,
	type FlowIssue,
	type FlowPlace,
	type FlowProposal,
	flowDiffSummary,
	type ProjectFlowMap,
	stepCitation,
} from "@nightshift/flows";

export type AuthoringProfile = {
	device: string;
	profile: string;
	name: string;
	deviceName: string;
	kind: "agent" | "model";
	description?: string | null;
	harness?: string;
	model?: string;
	decider?: string;
};

export type AuthoringToolInfo = { name: string; description: string | null };

export type AuthoringCliTool = AuthoringToolInfo & {
	program: string | null;
	signsIn: boolean;
};

export type AuthoringSkill = {
	name: string;
	description: string | null;
	source: "project" | "computer";
};

export type AuthoringRunStep = {
	id: string;
	flow: string | null;
	nodeId: string;
	nodeType: string;
	visit: number;
	outcome: string | null;
	error: string | null;
	note: string | null;
	test?: "pinned" | "skipped";
};

export type AuthoringRun = {
	id: string;
	status: string;
	reason: string | null;
	test?: { pinned: string[]; skipped: string[] };
	inputs: Record<string, unknown>;
	flow: Flow;
	flowUnread?: string;
	steps: AuthoringRunStep[];
	failedStepId: string | null;
	transcript: string[];
	transcriptHolds?: "so-far" | "cut";
};

export type AuthoringPort = {
	draft(): Promise<{ name: string; flow: Flow }>;
	flows(): Promise<ProjectFlowMap>;
	profiles(): Promise<AuthoringProfile[]>;
	tools(): Promise<{
		clis: AuthoringCliTool[];
		connections: AuthoringToolInfo[];
	}>;
	skills(): Promise<AuthoringSkill[]>;
	place(): Promise<FlowPlace>;
	run?: () => Promise<AuthoringRun | null>;
	propose(proposal: FlowProposal): void | Promise<void>;
};

export const AUTHORING_TOOLS = {
	getDraft: "get_draft",
	listFlows: "list_flows",
	getFlow: "get_flow",
	listProfiles: "list_profiles",
	listTools: "list_tools",
	listSkills: "list_skills",
	checkFlow: "check_flow",
	proposeFlow: "propose_flow",
	getRun: "get_run",
} as const;

export const PROPOSAL_REFUSALS = 2;

export const RUN_REPORT_LIMIT = 12_000;
const TRANSCRIPT_LIMIT = 6_000;
const STEP_LIMIT = 40;
const NOTE_LIMIT = 400;

export function cut(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function tail(text: string, max: number): string {
	return text.length > max ? `…${text.slice(text.length - max + 1)}` : text;
}

export function issueLines(issues: readonly FlowIssue[]): string {
	if (issues.length === 0) return "No issues.";
	return issues
		.map((issue) => `- ${issue.severity}: ${issue.message}`)
		.join("\n");
}

export const errorsOf = (issues: readonly FlowIssue[]) =>
	issues.filter((issue) => issue.severity === "error");

export function field(args: unknown, key: string): unknown {
	return typeof args === "object" && args !== null
		? (args as Record<string, unknown>)[key]
		: undefined;
}

export function flowRows(flows: ProjectFlowMap, skip?: string) {
	return Object.entries(flows)
		.filter(([name]) => name !== skip)
		.map(([name, flow]) =>
			flow
				? {
						name,
						description: flow.description ?? null,
						inputs: flow.inputs.map((input) => input.name),
						outputs: flow.outputs.map((output) => output.name),
						steps: flow.nodes.length,
					}
				: { name, valid: false },
		);
}

function testRunLine(test: { pinned: string[]; skipped: string[] }): string {
	const ids = (nodes: string[]) => nodes.map((id) => `\`${id}\``).join(", ");
	return [
		"Test run: a person started it from the editor. Its pinned and skipped nodes did not run",
		...(test.pinned.length > 0
			? [
					`Pinned (each gave the output of a step of an earlier run): ${ids(test.pinned)}`,
				]
			: []),
		...(test.skipped.length > 0
			? [
					`Skipped (each gave an outcome the person chose): ${ids(test.skipped)}`,
				]
			: []),
		"Only its spend counts in the numbers of the project.",
	].join(". ");
}

export function runReport(
	run: AuthoringRun,
	draft: Flow,
	what = "The draft",
	{ cite = false }: { cite?: boolean } = {},
): string {
	const name = (step: AuthoringRunStep) =>
		cite ? stepCitation(step.nodeId, step.id) : `\`${step.nodeId}\``;
	const lines: string[] = [
		`# Run ${run.id}`,
		"",
		`Status: ${run.status}${run.reason ? `. Why: ${cut(run.reason, NOTE_LIMIT)}` : ""}`,
	];
	if (run.test) lines.push(testRunLine(run.test));
	const inputs = JSON.stringify(run.inputs);
	if (inputs !== "{}") lines.push(`Inputs: ${cut(inputs, 1_000)}`);
	const diff = flowDiffSummary(diffFlows(run.flow, draft));
	lines.push(
		run.flowUnread
			? `Another version of Night Shift made the flow this run used, or it is broken (${run.flowUnread}), so it cannot be shown or compared.`
			: diff.empty
				? `${what} is the flow this run used.`
				: `${what} changed since this run: ${diff.added} steps added, ${diff.removed} removed, ${diff.changed} changed, ${diff.edges} edges changed.`,
	);
	lines.push("", "## Steps, in the order they ran");
	if (cite) {
		lines.push(
			"(Each step is a link. To cite a step in your answer, copy its link as written here.)",
		);
	}
	const steps = run.steps.slice(-STEP_LIMIT);
	if (steps.length < run.steps.length) {
		lines.push(`(the last ${steps.length} of ${run.steps.length})`);
	}
	const where = (step: AuthoringRunStep) =>
		step.flow ? ` in the called flow "${step.flow}"` : "";
	for (const step of steps) {
		const parts = [
			`- ${name(step)}${where(step)} (${step.nodeType}${step.visit > 1 ? `, visit ${step.visit}` : ""}): ${step.outcome ?? "running"}`,
		];
		if (step.test) {
			parts.push(
				`${step.test === "pinned" ? "pinned output" : "skipped"}: the node did not run`,
			);
		}
		if (step.error) parts.push(`error: ${cut(step.error, NOTE_LIMIT)}`);
		if (step.note) parts.push(`note: ${cut(step.note, NOTE_LIMIT)}`);
		lines.push(parts.join(". "));
	}
	const failed = run.steps.find((step) => step.id === run.failedStepId);
	if (failed) {
		lines.push(
			"",
			`The step that failed: ${name(failed)}${
				failed.flow
					? ` in the called flow "${failed.flow}". Read it with get_flow: a fix may belong there, or in the Subflow node that calls it`
					: ""
			}.`,
			"",
			`## The end of the transcript of \`${failed.nodeId}\``,
			"",
			...(run.transcriptHolds === "so-far"
				? ["The step still runs: this is what it saved until now.", ""]
				: run.transcriptHolds === "cut"
					? ["Night Shift could not read all of it: this is what it read.", ""]
					: []),
			"```",
			run.transcript.length > 0
				? tail(run.transcript.join("\n"), TRANSCRIPT_LIMIT)
				: "(empty)",
			"```",
		);
	}
	return cut(lines.join("\n"), RUN_REPORT_LIMIT);
}

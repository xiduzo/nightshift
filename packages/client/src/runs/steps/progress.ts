import type { RunDetail, StepSummary, TranscriptEntry } from "../types";

export type StepState = "running" | "waiting" | "failed" | "stopped" | "done";

const STOPPED_OUTCOMES = new Set(["stopped", "interrupted"]);

export function stepState(
	step: Pick<StepSummary, "endedAt" | "error" | "gate" | "outcome">,
): StepState {
	if (step.endedAt === null) return step.gate ? "waiting" : "running";
	if (step.error !== null) return "failed";
	return step.outcome !== null && STOPPED_OUTCOMES.has(step.outcome)
		? "stopped"
		: "done";
}

export function runningSteps<
	T extends Pick<StepSummary, "startedAt" | "endedAt">,
>(steps: readonly T[]): T[] {
	return steps
		.filter((step) => step.endedAt === null)
		.sort((a, b) => a.startedAt - b.startedAt);
}

export function nodeLabels(
	run: Pick<RunDetail, "flow" | "calledFlows">,
): Map<string, string> {
	const labels = new Map<string, string>();
	for (const flow of [...Object.values(run.calledFlows), run.flow]) {
		for (const node of flow.nodes) labels.set(node.id, node.label || node.id);
	}
	return labels;
}

export function stepName(
	step: Pick<StepSummary, "nodeId" | "visit">,
	labels: ReadonlyMap<string, string>,
): string {
	const name = labels.get(step.nodeId) ?? step.nodeId;
	return step.visit > 1 ? `${name} (visit ${step.visit})` : name;
}

export function stepPosition(
	steps: readonly Pick<StepSummary, "nodeId" | "scope">[],
	flow: Pick<RunDetail["flow"], "nodes">,
): { at: number; of: number } {
	const nodes = new Set(flow.nodes.map((node) => node.id));
	const started = new Set<string>();
	for (const step of steps) {
		if (step.scope === null && nodes.has(step.nodeId)) started.add(step.nodeId);
	}
	return { at: started.size, of: nodes.size };
}

export type AgentMessage = { id: string; text: string };

export type AgentMessages = ReadonlyMap<string, AgentMessage>;

export function applyAgentMessages(
	messages: AgentMessages,
	entries: readonly TranscriptEntry[],
): AgentMessages {
	let next: Map<string, AgentMessage> | null = null;
	const read = (stepId: string) => (next ?? messages).get(stepId);
	const write = (stepId: string, message: AgentMessage) => {
		next ??= new Map(messages);
		next.set(stepId, message);
	};
	for (const { stepId, seq, event } of entries) {
		if (event.type === "text" && !event.parentToolCallId) {
			const known = read(stepId);
			write(
				stepId,
				known && known.id === event.messageId
					? { id: known.id, text: known.text + event.delta }
					: { id: event.messageId, text: event.delta },
			);
		} else if (event.type === "report" && event.summary.trim() !== "") {
			write(stepId, { id: `report:${seq}`, text: event.summary });
		}
	}
	return next ?? messages;
}

export function markdownPreview(markdown: string, max = 280): string {
	for (let size = Math.max(max, 64) * 4; ; size *= 2) {
		const end =
			size >= markdown.length ? markdown.length : headEnd(markdown, size);
		const text = previewText(markdown.slice(0, end));
		if (end === markdown.length || text.length > max) {
			return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
		}
	}
}

function headEnd(markdown: string, size: number): number {
	const newline = markdown.lastIndexOf("\n", size - 1);
	const carriage = markdown.lastIndexOf("\r", size - 1);
	if (carriage > newline && markdown[carriage + 1] === "\n")
		return carriage + 2;
	return Math.max(newline, carriage) + 1;
}

function previewText(markdown: string): string {
	return markdown
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.filter((line) => !/^\s*(```|~~~)/.test(line))
		.map((line) =>
			line
				.replace(/^\s{0,3}#{1,6}\s+/, "")
				.replace(/^\s*>\s?/, "")
				.replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/, "• ")
				.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
				.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
				.replace(/(\*\*|__)(.+?)\1/g, "$2")
				.replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?=[^\w*]|$)/g, "$1$2")
				.replace(/`([^`]*)`/g, "$1")
				.trimEnd(),
		)
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

import {
	gateParts,
	groupToolCalls,
	markdownPreview,
	plainText,
	type TranscriptEntry,
	toolCallsSummary,
} from "@nightshift/client";
import { CONVERT_FORMAT_LABEL } from "@nightshift/flows";

export type TranscriptLineKind =
	| "step"
	| "agent"
	| "tools"
	| "command"
	| "output"
	| "night-shift";

export type TranscriptLine = {
	key: string;
	kind: TranscriptLineKind;
	text: string;
};

export const MAX_LINES = 300;
const MAX_OUTPUT = 2000;

export function transcriptLines(
	entries: readonly TranscriptEntry[],
	stepLabel: (stepId: string) => string,
): TranscriptLine[] {
	const lines: TranscriptLine[] = [];
	const at = new Map<string, number>();
	let step: string | null = null;
	const push = (line: TranscriptLine) => {
		at.set(line.key, lines.length);
		lines.push(line);
	};
	const append = (key: string, kind: TranscriptLineKind, text: string) => {
		const index = at.get(key);
		const line = index === undefined ? undefined : lines[index];
		if (index !== undefined && line) {
			lines[index] = { ...line, text: line.text + text };
		} else {
			push({ key, kind, text });
		}
	};

	for (const entry of entries) {
		const { event, seq, stepId } = entry;
		if ("parentToolCallId" in event && event.parentToolCallId) continue;
		if (stepId !== step) {
			step = stepId;
			push({ key: `step:${seq}`, kind: "step", text: stepLabel(stepId) });
		}
		switch (event.type) {
			case "text":
				append(`text:${stepId}:${event.messageId}`, "agent", event.delta);
				break;
			case "tool-start":
			case "tool-end": {
				const key = `tool:${stepId}:${event.toolCallId}`;
				if (!at.has(key)) push({ key, kind: "tools", text: event.name });
				break;
			}
			case "tool-call":
				push({ key: `tool-call:${seq}`, kind: "tools", text: event.tool });
				break;
			case "report":
				if (event.summary.trim() !== "") {
					push({
						key: `report:${seq}`,
						kind: "agent",
						text: event.summary,
					});
				}
				break;
			case "error":
				push({ key: `error:${seq}`, kind: "night-shift", text: event.message });
				break;
			case "command-start":
				push({ key: `command:${seq}`, kind: "command", text: event.command });
				break;
			case "command-output": {
				const last = lines.at(-1);
				if (last?.kind === "output") {
					lines[lines.length - 1] = {
						...last,
						text: (last.text + event.text).slice(-MAX_OUTPUT),
					};
				} else {
					push({
						key: `output:${seq}`,
						kind: "output",
						text: event.text.slice(-MAX_OUTPUT),
					});
				}
				break;
			}
			case "command-exit":
				push({
					key: `exit:${seq}`,
					kind: "night-shift",
					text:
						event.exitCode === null
							? "The command stopped."
							: event.exitCode === 0
								? "The command finished."
								: "The command failed.",
				});
				break;
			case "decision":
				push({
					key: `decision:${seq}`,
					kind: "night-shift",
					text: event.notes.trim()
						? `Chose ${event.label}. ${event.notes.trim()}`
						: `Chose ${event.label}.`,
				});
				break;
			case "gate-open":
				push({
					key: `gate:${seq}`,
					kind: "night-shift",
					text: `Asks: ${plainText(gateParts(event.question).headline)}`,
				});
				break;
			case "gate-resolved":
				push({
					key: `answer:${seq}`,
					kind: "night-shift",
					text: event.byDeadline
						? `Nobody answered in time. Picked ${event.choice}.`
						: event.note.trim()
							? `Answered ${event.choice}. Note: ${event.note.trim()}`
							: `Answered ${event.choice}.`,
				});
				break;
			case "wait":
				push({ key: `wait:${seq}`, kind: "night-shift", text: event.message });
				break;
			case "end":
				push({
					key: `end:${seq}`,
					kind: "night-shift",
					text: event.message ? `Ended. ${event.message}` : "Ended.",
				});
				break;
			case "service":
				push({
					key: `service:${seq}`,
					kind: "night-shift",
					text:
						event.state === "starting"
							? "Starts the service."
							: event.state === "ready"
								? "The service is ready."
								: `The service did not get ready. ${event.reason ?? ""}`.trim(),
				});
				break;
			case "since-last-run":
				push({
					key: `since-last-run:${seq}`,
					kind: "night-shift",
					text: `${event.new} new, ${event.changed} changed, ${event.same} the same since the last run.`,
				});
				break;
			case "convert": {
				const pair = `${formatLabel(event.from)} to ${formatLabel(event.to)}`;
				push({
					key: `convert:${seq}`,
					kind: "night-shift",
					text: event.problem
						? `Could not convert ${pair}. ${event.problem}`
						: `Converted ${pair}.`,
				});
				break;
			}
			case "web-request":
				push({
					key: `web-request:${seq}`,
					kind: "night-shift",
					text: `Asks ${event.method} ${event.url}`,
				});
				break;
			case "web-response":
				push({
					key: `web-response:${seq}`,
					kind: "night-shift",
					text:
						event.status === null
							? `No answer. ${event.text}`.trim()
							: `The server answered ${event.status} ${event.text}`.trim(),
				});
				break;
			case "lease":
				push({
					key: `lease:${seq}`,
					kind: "night-shift",
					text: event.held
						? `Took the lease ${event.name}.`
						: `${event.holderTitle ?? "Another run"} holds the lease ${event.name}.`,
				});
				break;
			default:
				break;
		}
	}
	const folded = groupToolCalls(lines, (line) => line.kind === "tools").map(
		(row): TranscriptLine => {
			const calls = row.kind === "item" ? [row.item] : row.items;
			const first = calls[0] ?? { key: "tools", kind: "tools", text: "" };
			return first.kind === "tools"
				? { ...first, text: toolCallsSummary(calls.map((call) => call.text)) }
				: first;
		},
	);
	const shown = folded
		.filter((line) => line.text.trim() !== "")
		.map((line) =>
			line.kind === "agent"
				? { ...line, text: markdownPreview(line.text, 1200) }
				: line,
		);
	const kept = shown.filter(
		(line, index) => line.kind !== "step" || shown[index + 1]?.kind !== "step",
	);
	if (kept.at(-1)?.kind === "step") kept.pop();
	return kept.slice(-MAX_LINES);
}

function formatLabel(format: string): string {
	return Object.hasOwn(CONVERT_FORMAT_LABEL, format)
		? CONVERT_FORMAT_LABEL[format as keyof typeof CONVERT_FORMAT_LABEL]
		: format;
}

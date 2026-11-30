import {
	type EndNode,
	endMessage,
	MAX_REPORT_BYTES,
	renderTemplate,
	reportText,
} from "@nightshift/flows";
import { Refusal, wordsFor } from "@nightshift/refusal";

import type { ReadFileResult } from "../../../device";
import type { StepOutputs } from "../../../log";
import type { RunResult } from "../../../run-status";
import {
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import {
	type BodyEnd,
	type BodyResult,
	RESUME_RULES,
	runStep,
	type StepHandle,
} from "../../step";

export function endStepNode(node: EndNode, ctx: StepContext): NodeAction {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: RESUME_RULES.fresh,
			outputs: (step) => ({ message: "", visit: step.visit }),
			async body(step) {
				const report = await reportOf(node, step);
				if (report.kind === "instead") return report.result;
				return endWith(node, step, report);
			},
			...(readsFile(node)
				? {
						givesUp: (step: StepHandle, why: string | null) =>
							endWith(node, step, {
								kind: "kept",
								kept: { text: "", cut: false },
								warning:
									why === null
										? `Night Shift could not read the report file on ${step.device.name}. ${WITHOUT_REPORT}`
										: `Night Shift could not read the report file. ${why} ${WITHOUT_REPORT}`,
							}),
					}
				: {}),
		});
}

async function endWith(
	node: EndNode,
	step: StepHandle,
	report: Kept,
): Promise<BodyEnd> {
	const message = endMessage(renderTemplate(node.message ?? "", step.tctx));
	if (report.warning !== null) {
		await step.warn("report", report.warning);
	}
	const { kept } = report;
	step.record(null, {
		type: "end",
		status: node.status,
		message,
		...(kept ? { report: { cut: kept.cut } } : {}),
	});
	return {
		kind: "end",
		outcome: node.status,
		outputs: {
			message: message ?? "",
			...(kept ? { report: kept.text } : {}),
			visit: step.visit,
		},
		error: null,
	};
}

const WITHOUT_REPORT = "The run ends without a report.";

type Kept = {
	kind: "kept";
	kept: { text: string; cut: boolean } | null;
	warning: string | null;
};

type KeptReport = Kept | { kind: "instead"; result: BodyResult };

function cutWarning(): string {
	const kb = MAX_REPORT_BYTES / 1024;
	return `This report is longer than ${kb} KB. Night Shift kept the first ${kb} KB.`;
}

async function reportOf(node: EndNode, step: StepHandle): Promise<KeptReport> {
	const { report } = node;
	if (report === undefined) return { kind: "kept", kept: null, warning: null };
	if (report.kind === "text") {
		const kept = reportText(renderTemplate(report.text, step.tctx));
		return { kind: "kept", kept, warning: kept.cut ? cutWarning() : null };
	}
	const path = renderTemplate(report.path, step.tctx).trim();
	const read = await readReport(path, step);
	if ("result" in read) return { kind: "instead", result: read.result };
	if (read.kind !== "text") {
		return {
			kind: "kept",
			kept: { text: "", cut: false },
			warning: `${unreadable(read, path, step.device.name)} ${WITHOUT_REPORT}`,
		};
	}
	const kept = reportText(read.text);
	const cut = read.cut || kept.cut;
	return {
		kind: "kept",
		kept: { text: kept.text, cut },
		warning: cut ? cutWarning() : null,
	};
}

type Unreadable =
	| Exclude<ReadFileResult, { kind: "text" }>
	| { kind: "empty" }
	| { kind: "refused"; message: string };

async function readReport(
	path: string,
	step: StepHandle,
): Promise<ReadFileResult | Unreadable | { result: BodyResult }> {
	if (path.startsWith("/")) return { kind: "outside" };
	const relative = path
		.split("/")
		.filter((part) => part !== "" && part !== ".")
		.join("/");
	if (relative === "") return { kind: "empty" };
	const { device } = step;
	try {
		return await device.readFile({
			cwd: step.worktree,
			path: relative,
			maxBytes: MAX_REPORT_BYTES,
			signal: step.signal,
		});
	} catch (error) {
		if (step.signal.aborted) {
			return {
				result: {
					kind: "aborted",
					outputs: { message: "", visit: step.visit },
				},
			};
		}
		if (error instanceof Refusal && error.kind === "unavailable") {
			return {
				result: {
					kind: "wait",
					reason: "network",
					message: error.message,
					resetAt: null,
					harnessSessionId: null,
				},
			};
		}
		return { kind: "refused", message: wordsFor(error) };
	}
}

function unreadable(why: Unreadable, path: string, device: string): string {
	switch (why.kind) {
		case "empty":
			return "The path of the report file is empty.";
		case "missing":
			return `Night Shift found no file "${path}" in the folder the run works in on ${device}.`;
		case "not-text":
			return `"${path}" is not a text file. Write the report as Markdown or plain text.`;
		case "outside":
			return `"${path}" is not a file inside the folder the run works in.`;
		case "refused":
			return `Night Shift could not read the report file. ${why.message}`;
	}
}

function messageOf(outputs: StepOutputs): string | null {
	return typeof outputs.message === "string" && outputs.message !== ""
		? outputs.message
		: null;
}

function reportTextOf(outputs: StepOutputs): string | null {
	return typeof outputs.report === "string" && outputs.report !== ""
		? outputs.report
		: null;
}

function readsFile(node: EndNode): boolean {
	return node.report?.kind === "file";
}

export const END: NodeKind<EndNode> = {
	...PLAIN_KIND,
	type: "end",
	make: endStepNode,
	works: (node) => (readsFile(node) ? "worktree" : null),
	followsWork: readsFile,
	aux: (node) => (readsFile(node) ? [{ kind: "wait" }] : []),
	resumeRules: () => RESUME_RULES.fresh,
	endSentence: (_node, _outcome, outputs) => messageOf(outputs),
	endResult: (node) => node.status satisfies RunResult,
	endReport: (_node, outputs) => reportTextOf(outputs),
};

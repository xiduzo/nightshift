import type { McpToolCall } from "@nightshift/agents/tools";
import {
	type JsonValue,
	renderValue,
	type TemplateContext,
	type ToolNode,
} from "@nightshift/flows";

import type { StepOutputs } from "../../../log";
import {
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import { outputVerdict } from "../../data";
import {
	type BodyResult,
	RESUME_RULES,
	runStep,
	type StepHandle,
} from "../../step";

export function toolNode(node: ToolNode, ctx: StepContext): NodeAction {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: TOOL.resumeRules(node),
			body: (step) => callTool(node, step),
		});
}

export const TOOL: NodeKind<ToolNode> = {
	...PLAIN_KIND,
	type: "tool",
	make: toolNode,
	works: () => "device",
	aux: () => [{ kind: "wait" }],
	resumeRules: () => RESUME_RULES.fresh,
	connections: (node) => [node.connection],
};

async function callTool(node: ToolNode, step: StepHandle): Promise<BodyResult> {
	const { visit, signal } = step;
	const empty: StepOutputs = { visit, data: null, text: "" };
	const end = (
		outcome: string,
		outputs: StepOutputs,
		error: string | null,
	): BodyResult => ({ kind: "end", outcome, outputs, error });

	const rendered = renderArguments(node.arguments, step.tctx);
	const result = await step.device.callTool({
		connection: node.connection,
		tool: node.tool,
		arguments: rendered,
		signal,
	});
	if (result.kind === "refused") return end("error", empty, result.message);
	const recordCall = (args: Record<string, JsonValue> | undefined) =>
		step.record(null, {
			type: "tool-call",
			connection: node.connection,
			tool: node.tool,
			arguments: args ?? {},
			...(args ? {} : { argumentsUnknown: true }),
		});
	if (result.kind === "failed") {
		if (signal.aborted) {
			if (result.arguments) recordCall(result.arguments);
			return { kind: "aborted", outputs: empty };
		}
		recordCall(result.arguments ?? result.asked);
		step.record(null, {
			type: "tool-called",
			isError: true,
			text: result.message,
			data: null,
		});
		return end("fail", empty, result.message);
	}

	recordCall(result.arguments);
	const data = dataOf(result);
	step.record(null, {
		type: "tool-called",
		isError: result.isError,
		text: result.text,
		data,
	});
	const outputs: StepOutputs = { ...empty, data, text: result.text };
	if (signal.aborted) return { kind: "aborted", outputs };
	if (data !== null && !result.isError) {
		const verdict = outputVerdict(node, data);
		if (verdict.kind === "broken") {
			return end(verdict.outcome, outputs, verdict.message);
		}
		if (verdict.kind === "warning") await step.warn("shape", verdict.message);
	}
	return end(
		result.isError ? "fail" : "pass",
		outputs,
		result.isError ? result.text || "The tool reported an error." : null,
	);
}

export function dataOf(call: McpToolCall): JsonValue | null {
	if (call.structuredContent) return call.structuredContent as JsonValue;
	const text = call.text.trim();
	if (text === "") return null;
	try {
		return JSON.parse(text) as JsonValue;
	} catch {
		return null;
	}
}

export function renderArguments(
	templates: Record<string, string>,
	tctx: TemplateContext,
): Record<string, JsonValue> {
	return Object.fromEntries(
		Object.entries(templates).map(([name, template]) => [
			name,
			renderValue(template, tctx),
		]),
	);
}

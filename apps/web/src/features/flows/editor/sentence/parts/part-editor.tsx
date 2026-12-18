import type { FlowNode, SuggestionKind } from "@nightshift/flows";
import type { ReactNode } from "react";
import { PartSuggest } from "../../../assistant";
import { CascadeSection } from "../../inspector";
import { TimeLimitEditor } from "../time-limit";
import { Fact } from "./blocks";
import { commandPart } from "./command-parts";
import { decidePart } from "./decide-shape-parts";
import { doPart, OutputPart, ReadsPart } from "./do-parts";
import { holdComposePart } from "./hold-compose-parts";
import type { PartContext } from "./part-context";

type CascadeNode = Extract<FlowNode, { cascade?: unknown }>;

function hasOutput(
	node: FlowNode,
): node is Parameters<typeof OutputPart>[0]["node"] {
	return [
		"agent",
		"command",
		"tool",
		"web-request",
		"value",
		"convert",
	].includes(node.type);
}

export function OutputFields({ ctx }: { ctx: PartContext }) {
	return hasOutput(ctx.node) ? (
		<OutputPart ctx={ctx} node={ctx.node} fieldsOnly />
	) : null;
}

function sharedPart(key: string, ctx: PartContext): ReactNode {
	const { node, edit } = ctx;
	switch (key) {
		case "timeout":
			return (
				<TimeLimitEditor
					value={node.timeoutMinutes}
					facts={ctx.facts}
					onChange={(timeoutMinutes) =>
						edit?.node((current) => {
							const { timeoutMinutes: _old, ...rest } = current;
							return (
								timeoutMinutes === undefined
									? rest
									: { ...rest, timeoutMinutes }
							) as FlowNode;
						})
					}
				/>
			);
		case "reads":
			return <ReadsPart ctx={ctx} />;
		case "output":
			return hasOutput(node) ? <OutputPart ctx={ctx} node={node} /> : null;
		case "cascade":
			return "cascade" in node ||
				["agent", "decision", "value", "call"].includes(node.type) ? (
				<CascadeSection
					projectId={ctx.projectId}
					flow={ctx.flow}
					node={node as CascadeNode}
					onChange={(change) =>
						edit?.node((current) => change(current as CascadeNode) as FlowNode)
					}
				/>
			) : null;
		default:
			return null;
	}
}

const SUGGESTS: Record<string, SuggestionKind> = {
	prompt: "prompt",
	outcomes: "outcomes",
	options: "outcomes",
	output: "output",
	arguments: "arguments",
	rule: "rules",
};

export function PartEditor({
	partKey,
	title,
	ctx,
}: {
	partKey: string;
	title: string;
	ctx: PartContext;
}) {
	const body =
		sharedPart(partKey, ctx) ??
		doPart(partKey, ctx) ??
		commandPart(partKey, ctx) ??
		decidePart(partKey, ctx) ??
		holdComposePart(partKey, ctx);
	const suggest = ctx.edit ? SUGGESTS[partKey] : undefined;
	return (
		<>
			{body ?? <Fact>Nothing to set here.</Fact>}
			{suggest ? (
				<PartSuggest node={ctx.node} kind={suggest} about={title} />
			) : null}
		</>
	);
}

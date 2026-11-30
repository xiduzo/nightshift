import {
	endsFlow,
	type Flow,
	type FlowNode,
	inferOutputType,
	inferSchema,
	isKitName,
	type JsonValue,
	RESERVED_DATA_KEYS,
	typedOutput,
} from "@nightshift/flows";
import type { Scope, StepOutcome, StepOutputs } from "../../log";
import type { KeptFlow } from "../../variables";
import { keptFlowOf, type OutputType, type StepContext } from "../context";

export type StepShapes = Record<string, Record<string, unknown>>;

function shapesFlowOf(
	ctx: Pick<StepContext, "run" | "flowName">,
	scope: Scope | null,
): KeptFlow | null {
	const flow = keptFlowOf(ctx, scope);
	return flow === null || isKitName(flow.flowName) ? null : flow;
}

export function stepShapes(
	ctx: Pick<StepContext, "run" | "flowName">,
	node: FlowNode,
	scope: Scope | null,
	outcome: StepOutcome,
	outputs: StepOutputs,
): StepShapes | undefined {
	const typed = typedOutput(node);
	if (typed === null || typed.schema !== undefined) return undefined;
	if (!endsFlow(node, outcome)) return undefined;
	const data = outputs[typed.field];
	if (data === undefined || data === null) return undefined;
	if (shapesFlowOf(ctx, scope) === null) return undefined;
	const schema = withoutReservedKeys(inferSchema(data));
	if (Object.keys(schema).length === 0) return undefined;
	return { [typed.field]: schema };
}

function withoutReservedKeys(
	schema: Record<string, unknown>,
): Record<string, unknown> {
	const properties = schema.properties as Record<string, unknown> | undefined;
	if (properties === undefined) return schema;
	const kept = Object.fromEntries(
		Object.entries(properties).filter(
			([key]) => !(RESERVED_DATA_KEYS as readonly string[]).includes(key),
		),
	);
	return { ...schema, properties: kept };
}

export function outputTypes(
	called: Pick<Flow, "outputs">,
	flowName: string,
	values: Readonly<Record<string, JsonValue>>,
): OutputType[] {
	if (isKitName(flowName)) return [];
	const types: OutputType[] = [];
	for (const output of called.outputs ?? []) {
		if (output.type !== undefined || !Object.hasOwn(values, output.name)) {
			continue;
		}
		const inferred = inferOutputType(values[output.name]);
		if (inferred === null) continue;
		types.push({ name: output.name, value: output.value, ...inferred });
	}
	return types;
}

export async function keepOutputTypes(
	ctx: StepContext,
	flowName: string,
	types: readonly OutputType[],
): Promise<void> {
	if (types.length === 0 || !ctx.keepOutputTypes) return;
	try {
		await ctx.keepOutputTypes(
			{
				spaceId: ctx.run.spaceId,
				projectId: ctx.run.projectId,
				flowName,
			},
			types,
		);
	} catch (error) {
		console.warn(
			`[engine] Night Shift could not keep the output types of the flow "${flowName}" of run ${ctx.run.id}:`,
			error,
		);
	}
}

export async function keepShapes(
	ctx: StepContext,
	scope: Scope | null,
	node: FlowNode,
	shapes: StepShapes,
): Promise<void> {
	const flow = shapesFlowOf(ctx, scope);
	if (flow === null || !ctx.keepShapes) return;
	try {
		await ctx.keepShapes(flow, { id: node.id, type: node.type }, shapes);
	} catch (error) {
		console.warn(
			`[engine] Night Shift could not keep the shape of node "${node.id}" of run ${ctx.run.id}:`,
			error,
		);
	}
}

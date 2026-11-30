import { type FlowNode, typedOutput } from "@nightshift/flows";

export type StepShapes = Record<string, Record<string, unknown>>;

export type OutputType = {
	name: string;
	value: string;
	type: string;
	schema?: Record<string, unknown>;
};

export function nodeWithShape(
	stored: unknown,
	type: string,
	shapes: StepShapes,
): Record<string, unknown> | null {
	if (typeof stored !== "object" || stored === null) return null;
	const node = stored as FlowNode;
	if (node.type !== type) return null;
	const typed = typedOutput(node);
	if (typed === null || typed.schema !== undefined) return null;
	const shape = shapes[typed.field];
	if (shape === undefined) return null;
	return { ...node, output: shape, outputInferred: true };
}

export function outputsWithTypes(
	stored: unknown,
	types: readonly OutputType[],
): Record<string, unknown>[] | null {
	if (!Array.isArray(stored)) return null;
	let changed = false;
	const outputs = (stored as Record<string, unknown>[]).map((output) => {
		const kept = types.find(
			(type) => type.name === output.name && type.value === output.value,
		);
		if (
			kept === undefined ||
			output.type !== undefined ||
			output.schema !== undefined
		) {
			return output;
		}
		changed = true;
		return {
			...output,
			type: kept.type,
			...(kept.schema !== undefined ? { schema: kept.schema } : {}),
			inferred: true,
		};
	});
	return changed ? outputs : null;
}

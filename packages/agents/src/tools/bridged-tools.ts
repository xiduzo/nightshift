import { toolDefinition } from "@tanstack/ai";
import type { BridgedTool } from "../port";

export type ToolSpec = {
	name: string;
	description: string;
	inputSchema: {
		type: "object";
		properties: Record<string, { type: string; description: string }>;
		required: string[];
	};
	readOnly?: true;
	server(args: unknown): Promise<string>;
};

export function readsOnly(tool: BridgedTool): boolean {
	return tool.metadata?.readOnly === true;
}

export function asBridgedTools(specs: readonly ToolSpec[]): BridgedTool[] {
	return specs.map((spec) =>
		toolDefinition({
			name: spec.name,
			description: spec.description,
			inputSchema: spec.inputSchema,
			...(spec.readOnly ? { metadata: { readOnly: true } } : {}),
		}).server((args: unknown) => spec.server(args)),
	);
}

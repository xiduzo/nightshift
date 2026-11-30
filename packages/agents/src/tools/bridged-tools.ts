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
	server(args: unknown): Promise<string>;
};

export function asBridgedTools(specs: readonly ToolSpec[]): BridgedTool[] {
	return specs.map((spec) =>
		toolDefinition({
			name: spec.name,
			description: spec.description,
			inputSchema: spec.inputSchema,
		}).server((args: unknown) => spec.server(args)),
	);
}

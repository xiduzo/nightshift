import type { AgentNode, HarnessName } from "../nodes";
import { FLOW_VERSION, type Flow } from "./schema";

export const QUICK_RUN_HARNESS: HarnessName = "claude-code";

export function singleAgentFlow(
	input: Pick<AgentNode, "prompt" | "permissionMode"> &
		Partial<
			Pick<AgentNode, "profile" | "harness" | "model" | "effort" | "skill">
		>,
): Flow {
	const model = input.model?.trim() || undefined;
	if (input.profile === undefined && model === undefined)
		throw new Error("Choose a profile or a model.");
	const node: AgentNode = {
		id: "agent",
		type: "agent",
		position: { x: 0, y: 0 },
		prompt: input.prompt,
		...(input.profile !== undefined ? { profile: input.profile } : {}),
		...(input.profile === undefined || input.harness !== undefined
			? { harness: input.harness ?? QUICK_RUN_HARNESS }
			: {}),
		...(model !== undefined ? { model } : {}),
		...(input.permissionMode !== undefined
			? { permissionMode: input.permissionMode }
			: {}),
		session: "fresh",
	};
	if (input.effort !== undefined) node.effort = input.effort;
	if (input.skill !== undefined) node.skill = input.skill;
	return {
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: "agent",
		nodes: [node],
		edges: [],
	};
}

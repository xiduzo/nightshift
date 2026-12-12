import { type AgentNode, knowledgeFolderPath } from "@nightshift/flows";
import type { SessionInput } from "../../../device";
import type { StepContext } from "../../context";

export function knowledgeOf(
	ctx: Pick<StepContext, "run" | "callPath">,
	node: AgentNode,
): Pick<SessionInput, "knowledge" | "knowledgeOnly" | "knowledgeAt"> {
	if (node.knowledge === false) return {};
	const { projectId, flowName } = ctx.run;
	const at =
		flowName === null
			? {}
			: {
					knowledgeAt: {
						flow: flowName,
						node: [...ctx.callPath, node.id].join("/"),
					},
				};
	if (Array.isArray(node.knowledge)) {
		const folders = node.knowledge.flatMap(
			(folder) => knowledgeFolderPath(folder) ?? [],
		);
		return { knowledgeOnly: { projectId, folders }, ...at };
	}
	return {
		knowledge: {
			projectId,
			...(node.knowledge === true ? { always: true } : {}),
		},
		...at,
	};
}

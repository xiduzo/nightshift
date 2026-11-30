import { knowledgeBrief, knowledgeTools } from "../knowledge";
import { asBridgedTools } from "../tools";

export function fakeKnowledgeTools() {
	const { tools, toolsInstruction } = knowledgeBrief({
		folder: "/data/knowledge/p1",
		learnings: false,
		tools: asBridgedTools(
			knowledgeTools(
				{
					searchKnowledge: async () => [
						{
							path: "wiki/deploy.md",
							title: "Deploy",
							snippet: [
								{ text: "We ", match: false },
								{ text: "deploy", match: true },
								{ text: " at night.", match: false },
							],
						},
					],
					readKnowledge: async () => null,
				},
				{ project: { id: "p1" } },
			),
		),
	});
	return { tools, toolsInstruction };
}

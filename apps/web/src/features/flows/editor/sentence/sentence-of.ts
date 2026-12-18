import type { FlowNode } from "@nightshift/flows";
import { callSentence, endSentence, joinSentence } from "./compose-sentences";
import { decisionSentence } from "./decide-sentences";
import {
	agentSentence,
	commandSentence,
	toolSentence,
	webRequestSentence,
} from "./do-sentences";
import { leaseSentence, serviceSentence, waitSentence } from "./hold-sentences";
import type { Sentence, SentenceContext } from "./sentence-model";
import {
	convertSentence,
	sinceSentence,
	valueSentence,
} from "./shape-sentences";

export function sentenceOf(node: FlowNode, ctx: SentenceContext): Sentence {
	switch (node.type) {
		case "agent":
			return agentSentence(node, ctx);
		case "command":
			return commandSentence(node, ctx);
		case "tool":
			return toolSentence(node, ctx);
		case "web-request":
			return webRequestSentence(node, ctx);
		case "decision":
			return decisionSentence(node, ctx);
		case "value":
			return valueSentence(node, ctx);
		case "convert":
			return convertSentence(node, ctx);
		case "since-last-run":
			return sinceSentence(node, ctx);
		case "wait":
			return waitSentence(node, ctx);
		case "lease":
			return leaseSentence(node, ctx);
		case "service":
			return serviceSentence(node, ctx);
		case "call":
			return callSentence(node, ctx);
		case "join":
			return joinSentence(node, ctx);
		case "end":
			return endSentence(node, ctx);
	}
}

import { answerTools, serveTools } from "./adapters/in/mcp-tool-server";
import {
	chatToolsForTurn,
	describeChatTool,
} from "./adapters/out/tanstack-chat-tools";
import { terminalTools } from "./adapters/out/tanstack-terminal-tools";
import { chatTurn } from "./application/chat-turn";
import { checkAgent } from "./application/check-agent";
import { explainRun } from "./application/explain-run";
import { learnFromRun } from "./application/learn-from-run";
import { terminalResources } from "./application/terminal-resources";
import { toolAnnotations } from "./catalog";
import { wireSessions } from "./sessions";
import { wireSuggestion } from "./suggestion";

export function wireAssistant() {
	const sessions = wireSessions();
	return {
		chatTurn: chatTurn({
			...sessions,
			toolsFor: chatToolsForTurn,
			describeTool: describeChatTool,
		}),
		checkAgent: checkAgent(sessions),
		explainRun: explainRun(sessions),
		learnFromRun: learnFromRun(sessions),
		serveTools: serveTools(toolAnnotations),
		answerTools: answerTools(toolAnnotations),
		terminalTools,
		terminalResources,
		...wireSuggestion(sessions),
	};
}

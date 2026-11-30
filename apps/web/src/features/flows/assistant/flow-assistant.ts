import {
	applySuggestion,
	type Flow,
	type Suggestion,
	type TextRange,
} from "@nightshift/flows";
import { createContext, useContext } from "react";
import { toast } from "sonner";
import { undoDraft } from "./draft-undo";

export type FlowAssistant = {
	projectId: string;
	flowName: string;
	flow: Flow;
	readFlow: () => Flow;
	changeFlow: (change: (flow: Flow) => Flow) => void;
};

export const INSPECTOR_SELECTOR = "[data-inspector]";

export const FlowAssistantContext = createContext<FlowAssistant | undefined>(
	undefined,
);

export function useFlowAssistant(): FlowAssistant | undefined {
	return useContext(FlowAssistantContext);
}

export function applyToDraft(
	assistant: FlowAssistant,
	nodeId: string | undefined,
	suggestion: Suggestion,
	selection?: TextRange,
): void {
	const after = applySuggestion(assistant.flow, nodeId, suggestion, selection);
	replaceDraft(
		assistant,
		after,
		"Suggestion applied. Save the flow to keep it.",
	);
}

export function replaceDraft(
	assistant: FlowAssistant,
	after: Flow,
	message: string,
	onUndo?: () => void,
): boolean {
	const before = assistant.flow;
	if (after === before) return false;
	assistant.changeFlow(() => after);
	toast.success(message, {
		action: {
			label: "Undo",
			onClick: () => {
				if (undoDraft(assistant, { before, after })) onUndo?.();
				else
					toast.info(
						"You changed the flow after that. Undo cannot bring it back now.",
					);
			},
		},
	});
	return true;
}

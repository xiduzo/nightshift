import type { AssistantAgent, Flow, FlowProposal } from "@nightshift/flows";
import { useCallback, useEffect, useRef, useState } from "react";
import { client } from "@/shared/api";
import { followChat, NO_ANSWER } from "./follow-chat";

export type StepChange =
	| { status: "idle" }
	| { status: "running"; activity: string | null }
	| { status: "ready"; proposal: FlowProposal; note: string; base: Flow }
	| { status: "failed"; message: string };

export function stepMessage(step: string, text: string): string {
	return `Change only the step "${step}" of this flow, unless the change needs more. ${text.trim()}`;
}

export function useStepChange(projectId: string, flowName: string) {
	const [state, setState] = useState<StepChange>({ status: "idle" });
	const running = useRef<AbortController | null>(null);
	useEffect(() => () => running.current?.abort(), []);

	const ask = useCallback(
		(step: string, text: string, flow: Flow, agent: AssistantAgent = {}) => {
			if (!text.trim()) return;
			running.current?.abort();
			const controller = new AbortController();
			running.current = controller;
			let note = "";
			let proposal: FlowProposal | null = null;
			let error: string | null = null;
			setState({ status: "running", activity: null });
			void followChat({
				client,
				request: {
					projectId,
					flowName,
					flow,
					entry: "flow.improve",
					message: stepMessage(step, text),
					...agent,
				},
				signal: controller.signal,
				onEvent: (event) => {
					if (event.type === "activity")
						setState({ status: "running", activity: event.text });
					else if (event.type === "text") note += event.delta;
					else if (event.type === "proposal") proposal = event.proposal;
					else if (event.type === "error") error = event.message;
				},
			}).then((end) => {
				if (running.current !== controller) return;
				running.current = null;
				if (end.kind === "stopped") setState({ status: "idle" });
				else if (proposal)
					setState({
						status: "ready",
						proposal,
						note: note.trim(),
						base: flow,
					});
				else
					setState({
						status: "failed",
						message:
							error ??
							(end.kind === "broken" || end.kind === "error"
								? end.message
								: null) ??
							(note.trim() || NO_ANSWER),
					});
			});
		},
		[projectId, flowName],
	);

	const stop = useCallback(() => {
		running.current?.abort();
		running.current = null;
		setState({ status: "idle" });
	}, []);

	return { state, ask, stop };
}

import type { Suggestion, SuggestionRequest } from "@nightshift/flows";
import { useCallback, useEffect, useRef, useState } from "react";
import { client } from "@/shared/api";
import { followSuggestion } from "./follow-suggestion";

export type SuggestionState =
	| { status: "idle" }
	| { status: "running"; activity: string | null }
	| { status: "ready"; suggestion: Suggestion }
	| { status: "failed"; message: string };

const IDLE: SuggestionState = { status: "idle" };

export function useSuggestion() {
	const [state, setState] = useState<SuggestionState>(IDLE);
	const running = useRef<AbortController | null>(null);

	useEffect(() => () => running.current?.abort(), []);

	const start = useCallback((request: SuggestionRequest) => {
		running.current?.abort();
		const controller = new AbortController();
		running.current = controller;
		setState({ status: "running", activity: null });
		void followSuggestion({
			client,
			request,
			signal: controller.signal,
			onActivity: (activity) => {
				if (!controller.signal.aborted)
					setState({ status: "running", activity });
			},
		}).then((result) => {
			if (controller.signal.aborted) return;
			running.current = null;
			setState(
				result.ok
					? { status: "ready", suggestion: result.suggestion }
					: { status: "failed", message: result.message },
			);
		});
	}, []);

	const stop = useCallback(() => {
		running.current?.abort();
		running.current = null;
		setState(IDLE);
	}, []);

	return { state, start, stop };
}

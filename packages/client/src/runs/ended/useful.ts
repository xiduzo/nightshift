import { isTestRun, usefulAnswer } from "@nightshift/engine/run-status";

import type { RunStatus } from "../types";

export type UsefulView = "hidden" | "ask" | "yes" | "no";

export const USEFUL_QUESTION = "Was this run useful?";

export const USEFUL_HINT =
	"Flow health uses your answers to show what a useful result costs.";

export const USEFUL_ERROR = "Night Shift did not save that. Try again.";

const remembered = new Map<string, boolean>();

export function rememberedUseful(runId: string): boolean | null {
	if (!remembered.has(runId)) return null;
	return remembered.get(runId) === true;
}

export function rememberUseful(runId: string, useful: boolean): void {
	remembered.set(runId, useful);
}

export function knownUseful(
	scores: readonly { score: string; value: number }[] | undefined,
	rememberedChoice: boolean | null,
): boolean | null {
	if (rememberedChoice !== null) return rememberedChoice;
	return usefulAnswer(scores);
}

export function usefulView(
	status: RunStatus,
	known: boolean | null,
	run: { test?: unknown },
): UsefulView {
	if (status !== "finished" || isTestRun(run)) return "hidden";
	if (known === null) return "ask";
	return known ? "yes" : "no";
}

export function usefulLabel(view: "yes" | "no"): string {
	return view === "yes"
		? "You found this run useful."
		: "You did not find this run useful.";
}

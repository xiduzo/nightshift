import { type Href, router } from "expo-router";

function runHref(runId: string): Href {
	return { pathname: "/runs/[runId]", params: { runId } };
}

export function openRun(runId: string): void {
	router.push(runHref(runId));
}

import type { RunStatus, RunSummary } from "@nightshift/client";

export type RetrySend = {
	runId: string;
	status: "idle" | "pending" | "success" | "error";
	submittedAt: number;
};

export function retryState(
	run: Pick<RunSummary, "id" | "endedAt">,
	sends: readonly RetrySend[],
): "sending" | "sent" | null {
	let last: RetrySend | undefined;
	for (const send of sends) {
		if (send.runId !== run.id) continue;
		if (!last || send.submittedAt > last.submittedAt) last = send;
	}
	if (!last) return null;
	if (run.endedAt !== null && run.endedAt > last.submittedAt) return null;
	if (last.status === "pending") return "sending";
	if (last.status === "success") return "sent";
	return null;
}

export function retryLabel(status: RunStatus): "Retry" | "Resume" {
	return status === "failed" ? "Retry" : "Resume";
}

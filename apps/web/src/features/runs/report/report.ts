import type { RunDetail, StepSummary } from "@/shared/api";

export function reportLink(report: { runId: string; stepId: string }) {
	return {
		to: "/runs/$runId",
		params: { runId: report.runId },
		search: { step: report.stepId },
	} as const;
}

export function stepReport(
	step: Pick<StepSummary, "id" | "nodeType" | "outputs">,
	warnings: RunDetail["warnings"],
): { text: string; cut: boolean } | null {
	if (step.nodeType !== "end") return null;
	const text = step.outputs.report;
	if (typeof text !== "string" || text.trim() === "") return null;
	return {
		text,
		cut: warnings.some(
			(warning) => warning.kind === "report" && warning.stepId === step.id,
		),
	};
}

export function reportFileName(flowName: string | null): string {
	const base = (flowName ?? "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return `${base || "run"}-report.md`;
}

export type RunReport = {
	stepId: string;
	text: string;
	partial: boolean;
	cut: boolean;
};

type ReportSource = {
	report?: { stepId: string; excerpt: string; more: boolean };
	steps: readonly { id: string; outputs: Readonly<Record<string, unknown>> }[];
	warnings: readonly { kind: string; stepId: string | null }[];
};

export function runReport(detail: ReportSource): RunReport | null {
	const glance = detail.report;
	if (!glance) return null;
	const output = detail.steps.find((step) => step.id === glance.stepId)?.outputs
		.report;
	const whole = typeof output === "string" && output !== "" ? output : null;
	return {
		stepId: glance.stepId,
		text: whole ?? glance.excerpt,
		partial: whole === null && glance.more,
		cut: detail.warnings.some(
			(warning) =>
				warning.kind === "report" && warning.stepId === glance.stepId,
		),
	};
}

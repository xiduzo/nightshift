import {
	type GateChoice,
	type RunSummary,
	runNow,
	waitedText,
} from "@nightshift/client";

import { retryLabel } from "./retry";

export type StoppedOption = GateChoice & {
	act: string;
	do: "retry" | "leave";
};

const LEAVE_IT = "Leave it";

export function stoppedOptions(run: RunSummary): StoppedOption[] {
	const label = retryLabel(run.status);
	const go: StoppedOption = {
		name: label,
		color: "green",
		impact:
			label === "Retry"
				? "The run continues at the step that failed."
				: "The run continues at the step where it stopped.",
		act: `${label} run`,
		do: "retry",
	};
	const leave: StoppedOption = {
		name: LEAVE_IT,
		color: "gray",
		impact: "It goes off this list. It stays in Runs.",
		act: "Leave run",
		do: "leave",
	};
	return runNow(run).allows.resume ? [go, leave] : [leave];
}

export function stoppedFacts(
	run: Pick<RunSummary, "flowName" | "createdAt" | "endedAt">,
	{
		projectName,
		statusLabel,
		time,
	}: {
		projectName: string | null;
		statusLabel: string;
		time: (epochMs: number) => string;
	},
): string {
	const end = run.endedAt ?? run.createdAt;
	return [
		projectName,
		run.flowName,
		`${statusLabel} at ${time(end)}`,
		run.endedAt === null ? null : `Ran for ${waitedText(end - run.createdAt)}`,
	]
		.filter(Boolean)
		.join(" · ");
}

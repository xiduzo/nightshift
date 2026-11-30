import { runTime } from "@nightshift/client";
import type { StepSummary } from "@/shared/api";
import { formatDuration, useNow } from "@/shared/format";

export function Elapsed({ start, end }: { start: number; end: number | null }) {
	const now = useNow(end === null ? 1000 : null);
	return <>{formatDuration((end ?? now) - start)}</>;
}

export function useWorkTime(steps: StepSummary[], start: number) {
	const going = steps.some((step) => step.endedAt === null);
	const now = useNow(going ? 1000 : null);
	const time = runTime(steps, start, now);
	return {
		active: formatDuration(time.active),
		waited: time.waited >= 1000 ? formatDuration(time.waited) : null,
		slept: time.slept >= 1000 ? formatDuration(time.slept) : null,
		open: formatDuration(time.open),
	};
}

export function WorkTime({
	steps,
	start,
}: {
	steps: StepSummary[];
	start: number;
}) {
	return <>{useWorkTime(steps, start).active}</>;
}

export function StepDuration({ step }: { step: StepSummary }) {
	return <WorkTime steps={[step]} start={step.startedAt} />;
}

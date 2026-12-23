import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { memo } from "react";
import type { StepSummary } from "@/shared/api";
import { formatDuration, useNow } from "@/shared/format";

type Leg = "done" | "running" | "waiting" | "failed";

const LEG: Record<Leg, { bar: string; word: string }> = {
	done: { bar: "bg-status-finished", word: "done" },
	running: { bar: "bg-status-running", word: "works now" },
	waiting: { bar: "bg-status-waiting", word: "waits for you" },
	failed: { bar: "bg-status-failed", word: "failed" },
};

function legOf(step: StepSummary): Leg {
	if (step.error !== null) return "failed";
	if (step.endedAt !== null) return "done";
	return step.gate ? "waiting" : "running";
}

function weightOf(ms: number): number {
	return Math.max(1, Math.sqrt(Math.max(0, ms) / 1000));
}

export const StepBar = memo(function StepBar({
	steps,
	ahead,
	live,
	onShowStep,
}: {
	steps: StepSummary[];
	ahead: number;
	live: boolean;
	onShowStep: (stepId: string) => void;
}) {
	const now = useNow(live ? 1000 : null);
	const top = steps.filter((step) => step.scope === null);
	const weights = top.map((step) =>
		weightOf((step.endedAt ?? now) - step.startedAt),
	);
	const usual =
		weights.length > 0
			? weights.reduce((sum, weight) => sum + weight, 0) / weights.length
			: 1;
	return (
		<nav
			aria-label={`${top.length} ${top.length === 1 ? "step" : "steps"}${ahead > 0 ? `, about ${ahead} ahead` : ""}`}
			className="flex h-2 items-center gap-1"
		>
			{top.map((step, index) => {
				const leg = legOf(step);
				const ms = (step.endedAt ?? now) - step.startedAt;
				const label = `${step.nodeId} · ${LEG[leg].word} · ${formatDuration(ms)}`;
				return (
					<Tooltip key={step.id}>
						<TooltipTrigger
							render={
								<button
									type="button"
									aria-label={label}
									onClick={() => onShowStep(step.id)}
									style={{ flexGrow: weights[index] }}
									className={cn(
										"h-1.5 min-w-1 basis-0 rounded-full transition-opacity outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring/50",
										LEG[leg].bar,
									)}
								/>
							}
						/>
						<TooltipContent>{label}</TooltipContent>
					</Tooltip>
				);
			})}
			{Array.from({ length: ahead }, (_, index) => (
				<span
					key={`ahead-${index}`}
					aria-hidden="true"
					style={{ flexGrow: usual }}
					className="h-1.5 min-w-1 basis-0 rounded-full bg-muted"
				/>
			))}
			{live ? (
				<span
					aria-hidden="true"
					className="size-2.5 shrink-0 rounded-full border-2 border-foreground"
				/>
			) : null}
		</nav>
	);
});

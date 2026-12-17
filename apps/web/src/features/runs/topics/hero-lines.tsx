import {
	comparisonNeeds,
	energyCompared,
	formatWh,
	type StatusKey,
	tokensLabel,
	usualRunEnergy,
	walkerName,
} from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { cn } from "@nightshift/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	HourglassIcon,
	LeafIcon,
	type LucideIcon,
	MonitorIcon,
	ReceiptIcon,
	TimerIcon,
	ZapIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { RunDetail, StepSummary } from "@/shared/api";
import { EstimateNote } from "@/shared/energy";
import { formatDuration, formatTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { runEnergyQueries } from "../queries";
import { CostText, useWorkTime } from "../status";
import { STATUS_TONE } from "./status-tone";
import { StepBar } from "./step-bar";

const START_WAIT_MS = 60_000;
const LINE = "flex h-7 items-center gap-2 text-xs";

export function startWait(
	run: Pick<RunDetail, "trigger" | "createdAt">,
): { from: number; ms: number } | null {
	if (run.trigger.kind === "manual") return null;
	const ms = run.createdAt - run.trigger.at;
	return ms >= START_WAIT_MS ? { from: run.trigger.at, ms } : null;
}

function LineBody({
	icon: Icon,
	tone,
	value,
	note,
}: {
	icon: LucideIcon;
	tone?: string;
	value: ReactNode;
	note: ReactNode;
}) {
	return (
		<>
			<Icon
				className={cn("size-3.5 shrink-0", tone ?? "text-muted-foreground")}
				aria-hidden="true"
			/>
			<span className="font-mono tabular-nums">{value}</span>
			<span className="ml-auto min-w-0 truncate pl-4 text-muted-foreground">
				{note}
			</span>
		</>
	);
}

function Hover({ children, hover }: { children: ReactNode; hover: ReactNode }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span className="underline decoration-dotted underline-offset-4" />
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent className="flex max-w-xs flex-col items-start gap-0.5 tabular-nums">
				{hover}
			</TooltipContent>
		</Tooltip>
	);
}

export function EndedHero({
	run,
	status,
	word,
	steps,
	onShowStep,
	children,
}: {
	run: RunDetail;
	status: StatusKey;
	word: string;
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
	children: ReactNode;
}) {
	const ended = run.endedAt ?? run.lastActivityAt;
	const count = steps.filter((step) => step.scope === null).length;
	return (
		<section aria-label="How the run ended" className="flex flex-col gap-3">
			<p className="flex items-baseline gap-2">
				<span
					className={cn(
						"size-2 shrink-0 self-center rounded-full",
						STATUS_TONE[status].dot,
					)}
					aria-hidden="true"
				/>
				<span className={cn("text-lg font-medium", STATUS_TONE[status].text)}>
					{word}
				</span>
				<span className="ml-auto shrink-0 font-mono text-base font-medium tabular-nums">
					<LocalTime at={ended}>{formatTime(ended)}</LocalTime>
				</span>
				<span className="shrink-0 text-xs text-muted-foreground">ended</span>
			</p>
			<StepBar steps={steps} ahead={0} live={false} onShowStep={onShowStep} />
			<div className="flex flex-col gap-0.5">
				<p className={LINE}>
					<LineBody
						icon={TimerIcon}
						tone="text-status-running"
						value={formatDuration(ended - run.createdAt)}
						note={`${count} ${count === 1 ? "step" : "steps"} · started ${formatTime(run.createdAt)}`}
					/>
				</p>
				{children}
			</div>
		</section>
	);
}

export function EnergyLine({ run }: { run: RunDetail }) {
	const energy = useQuery(
		runEnergyQueries.energy(run.id, run.endedAt === null),
	).data;
	if (!energy) return null;
	const compared = energyCompared(energy.position);
	const computer = run.metrics.computer;
	const usual = usualRunEnergy(energy);
	const needs = comparisonNeeds(energy);
	return (
		<p className={LINE}>
			<LineBody
				icon={ZapIcon}
				tone="text-status-waiting"
				value={
					<Hover
						hover={
							<>
								<span>This run used ≈ {formatWh(energy.wh)}.</span>
								{computer ? (
									<span>
										Of that, {run.device.name ?? "this computer"} used{" "}
										{computer.kind === "measured"
											? `${formatWh(computer.wh)}, measured`
											: `≈ ${formatWh(computer.wh)}, from its CPU time`}
										. The rest is the estimate of the models.
									</span>
								) : null}
								{usual ? <span>{usual}</span> : null}
								{needs ? <span>{needs}</span> : null}
								<EstimateNote />
							</>
						}
					>
						≈ {formatWh(energy.wh)}
					</Hover>
				}
				note={compared ? `${compared} for this flow` : "no usual energy yet"}
			/>
		</p>
	);
}

export function CostLine({
	run,
	steps,
}: {
	run: RunDetail;
	steps: StepSummary[];
}) {
	const time = useWorkTime(steps, run.createdAt);
	const tokens = tokensLabel(run.metrics.tokens);
	return (
		<p className={LINE}>
			<LineBody
				icon={ReceiptIcon}
				value={<CostText cost={run} />}
				note={
					<>
						{tokens ? `${tokens} · ` : null}
						run{" "}
						{time.waited || time.slept ? (
							<Hover
								hover={
									<span>
										Worked {time.active}
										{time.waited ? ` · waited for you ${time.waited}` : ""}
										{time.slept ? ` · slept ${time.slept}` : ""} · open{" "}
										{time.open}
									</span>
								}
							>
								{time.active}
							</Hover>
						) : (
							time.active
						)}
					</>
				}
			/>
		</p>
	);
}

export function WalkerLine({ run }: { run: RunDetail }) {
	return (
		<p className={LINE}>
			<LineBody
				icon={MonitorIcon}
				value={walkerName(run.walker)}
				note={run.walker.thisDevice ? "this computer" : "runs there"}
			/>
		</p>
	);
}

export function WaitedLine({ run }: { run: RunDetail }) {
	const start = startWait(run);
	if (!start) return null;
	const cleaner = run.hour?.cleaner === true;
	const source = run.trigger.kind === "webhook" ? "webhook" : "schedule";
	return (
		<p className={LINE}>
			<LineBody
				icon={cleaner ? LeafIcon : HourglassIcon}
				tone={cleaner ? "text-status-finished" : undefined}
				value={
					<>
						Waited{" "}
						<Hover
							hover={
								<span>
									{source === "webhook"
										? "The webhook came"
										: "The schedule fired"}{" "}
									at{" "}
									<LocalTime at={start.from}>
										{formatTime(start.from)}
									</LocalTime>
									. The run started at{" "}
									<LocalTime at={run.createdAt}>
										{formatTime(run.createdAt)}
									</LocalTime>
									{cleaner && run.hour
										? `, in a cleaner hour with ${Math.round(run.hour.share)}% sun and wind.`
										: "."}
								</span>
							}
						>
							{formatDuration(start.ms)}
						</Hover>
					</>
				}
				note={cleaner ? `${source} · cleaner hour` : source}
			/>
		</p>
	);
}

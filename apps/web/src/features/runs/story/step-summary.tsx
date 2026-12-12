import { KEPT_STEP_LABEL, standInLabel, waitedText } from "@nightshift/client";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Link } from "@tanstack/react-router";
import {
	CircleXIcon,
	HistoryIcon,
	PinIcon,
	SkipForwardIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import type { RunDetail, StepSummary as Step } from "@/shared/api";
import { CodeView } from "@/shared/code";
import { formatDayTime } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { type ItemScope, stepProse, stepRunsEach } from "../steps";
import { CallDetail } from "./call-detail";
import { ItemList } from "./item-list";
import { StepClimb } from "./step-climb";

function StandIn({
	step,
	test,
}: {
	step: Step;
	test: NonNullable<Step["test"]>;
}) {
	const from = step.pinnedFrom;
	return (
		<Item variant="outline" size="sm">
			<ItemMedia variant="icon">
				{test === "pinned" ? <PinIcon /> : <SkipForwardIcon />}
			</ItemMedia>
			<ItemContent>
				<ItemTitle>{standInLabel(test)}</ItemTitle>
				<ItemDescription>
					{test === "skipped" ? (
						"The node did not run. It gave the outcome you chose."
					) : from ? (
						<>
							From the run of{" "}
							<Link
								to="/runs/$runId"
								params={{ runId: from.runId }}
								search={{ step: from.stepId }}
							>
								<LocalTime at={from.endedAt}>
									{formatDayTime(from.endedAt)}
								</LocalTime>
							</Link>
							. The node did not run.
						</>
					) : (
						"The node did not run."
					)}
				</ItemDescription>
			</ItemContent>
		</Item>
	);
}

function KeptStep({ from }: { from: NonNullable<Step["keptFrom"]> }) {
	return (
		<Item variant="outline" size="sm">
			<ItemMedia variant="icon">
				<HistoryIcon />
			</ItemMedia>
			<ItemContent>
				<ItemTitle>{KEPT_STEP_LABEL}</ItemTitle>
				<ItemDescription>
					Kept from the run of{" "}
					<Link
						to="/runs/$runId"
						params={{ runId: from.runId }}
						search={{ step: from.stepId }}
					>
						<LocalTime at={from.endedAt}>
							{formatDayTime(from.endedAt)}
						</LocalTime>
					</Link>
					. The node did not run again, so this run did not pay for it.
				</ItemDescription>
			</ItemContent>
		</Item>
	);
}

export function StepSummary({
	run,
	steps,
	step,
	focus,
	onSelectItem,
	context,
}: {
	run: RunDetail;
	steps: Step[];
	step: Step;
	focus: ItemScope;
	onSelectItem: (scope: ItemScope) => void;
	context?: ReactNode;
}) {
	const prose = stepProse(step);
	const logTail =
		(step.nodeType === "command" || step.nodeType === "wait") &&
		typeof step.outputs.log_tail === "string"
			? step.outputs.log_tail.trim()
			: "";
	const exitCode = step.outputs.exit_code;
	const each = stepRunsEach(run, steps, step);
	const waited =
		step.nodeType === "wait" && typeof step.outputs.waited_minutes === "number"
			? step.outputs.waited_minutes
			: null;
	const hasBody =
		step.test ||
		step.keptFrom ||
		step.error ||
		prose ||
		logTail ||
		waited !== null ||
		step.nodeType === "call";

	return (
		<div className="flex min-w-0 flex-col gap-4">
			{context ? (
				<div className="min-w-0 text-xs text-muted-foreground">{context}</div>
			) : null}
			{step.test ? <StandIn step={step} test={step.test} /> : null}
			{step.keptFrom ? <KeptStep from={step.keptFrom} /> : null}
			<StepClimb steps={steps} step={step} runStatus={run.status} />
			{step.error ? (
				<Alert variant="destructive">
					<CircleXIcon aria-hidden="true" />
					<AlertTitle>Why it failed</AlertTitle>
					<AlertDescription className="break-words whitespace-pre-wrap">
						{step.error}
					</AlertDescription>
				</Alert>
			) : null}
			{prose ? (
				<p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
					{prose}
				</p>
			) : null}
			{waited !== null ? (
				<p className="text-sm leading-relaxed">
					{step.outcome === "timeout"
						? `Timed out after ${waitedText(waited * 60_000)}.`
						: step.outcome === null
							? `Waiting for ${waitedText(waited * 60_000)} so far.`
							: `Waited ${waitedText(waited * 60_000)}.`}
				</p>
			) : null}
			{logTail ? (
				<CodeView
					code={logTail}
					language="text"
					title={
						exitCode === undefined || exitCode === ""
							? "Last output"
							: `Last output · exit ${String(exitCode)}`
					}
				/>
			) : null}
			{step.nodeType === "call" && each ? (
				<div className="overflow-hidden rounded-lg border">
					<ItemList
						runId={run.id}
						step={step}
						steps={steps}
						selectedItem={focus}
						onSelectItem={onSelectItem}
					/>
				</div>
			) : null}
			{step.nodeType === "call" && !each ? (
				<div className="overflow-hidden rounded-lg border">
					<CallDetail
						run={run}
						steps={steps}
						step={step}
						focused={focus?.parentStepId === step.id && focus.itemId === null}
						onFocus={onSelectItem}
					/>
				</div>
			) : null}
			{hasBody ? null : (
				<p className="text-xs text-muted-foreground">
					{step.outcome === null
						? "The summary shows when the step ends. Follow the step live in the transcript."
						: "This step left no summary. The transcript shows what it did."}
				</p>
			)}
		</div>
	);
}

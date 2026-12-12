import { changedFiles, stepTodos } from "@nightshift/client";
import type { FlowNode } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import {
	Marker,
	MarkerContent,
	MarkerIcon,
} from "@nightshift/ui/components/marker";
import { HandIcon, TriangleAlertIcon } from "lucide-react";
import { memo, type ReactNode, useMemo } from "react";
import { NODE_TYPE, OutcomeBadge, stepState } from "@/features/flows";
import type { Artifact, RunDetail, RunStatus, StepSummary } from "@/shared/api";
import { ChangedFiles, RunArtifacts } from "../files";
import { RunReport, reportFileName, stepReport } from "../report";
import { KeptStepBadge, StandInBadge, StepDuration } from "../status";
import { type ItemScope, nodeOfStep, stepOutcomeColor } from "../steps";
import { StepTranscript, type TranscriptState } from "../transcript";
import { stepLearnings } from "./proposed-learnings";
import { StepLearnings } from "./step-learnings";
import { StepPlan } from "./step-plan";
import { StepSources } from "./step-sources";
import { StepSummary as StepSummaryView } from "./step-summary";

type ChapterProps = {
	run: RunDetail;
	steps: StepSummary[];
	step: StepSummary;
	runStatus: RunStatus;
	transcript: TranscriptState;
	artifacts: Artifact[];
	connecting: boolean;
	answerPending: boolean;
	warned: boolean;
	focus: ItemScope;
	onSelectItem: (scope: ItemScope) => void;
	onShowStep: (stepId: string) => void;
	stepContext?: ((step: StepSummary) => ReactNode) | undefined;
	stepAction?: ((step: StepSummary) => ReactNode) | undefined;
};

type BodyProps = Omit<ChapterProps, "stepContext" | "stepAction"> & {
	node?: FlowNode | undefined;
	context?: ReactNode;
};

export const StepChapter = memo(function StepChapter(props: ChapterProps) {
	const { run, steps, step, runStatus, warned, stepContext, stepAction } =
		props;
	const node = nodeOfStep(run, steps, step);
	const outcomeColor = stepOutcomeColor(run, steps, step);
	const Icon = step.gate !== null ? HandIcon : NODE_TYPE[step.nodeType].icon;
	return (
		<section aria-label={step.nodeId} className="flex flex-col gap-4">
			<div className="flex items-center gap-2">
				<Marker variant="separator" className="min-w-0 flex-1 text-xs">
					<MarkerIcon>
						<Icon />
					</MarkerIcon>
					<MarkerContent className="flex items-center gap-2">
						<span className="font-mono font-medium text-foreground">
							{step.nodeId}
						</span>
						{step.visit > 1 ? <span>visit {step.visit}</span> : null}
						<span className="tabular-nums">
							<StepDuration step={step} />
						</span>
						<OutcomeBadge
							state={stepState(step, runStatus)}
							color={outcomeColor}
						/>
						{step.test ? <StandInBadge test={step.test} /> : null}
						{step.keptFrom ? <KeptStepBadge /> : null}
						{warned ? (
							<TriangleAlertIcon
								className="size-3.5 text-status-waiting"
								aria-label="This step has a warning"
							/>
						) : null}
					</MarkerContent>
				</Marker>
				{stepAction?.(step)}
			</div>
			<ChapterBody {...props} node={node} context={stepContext?.(step)} />
		</section>
	);
});

function ChapterBody({
	run,
	steps,
	step,
	transcript,
	artifacts,
	connecting,
	answerPending,
	node,
	focus,
	onSelectItem,
	onShowStep,
	context,
}: BodyProps) {
	const items = transcript.items;
	const { calls, edits } = transcript.calls;
	const todos = useMemo(() => stepTodos(calls), [calls]);
	const learnings = useMemo(() => stepLearnings(items), [items]);
	const changes = transcript.changes;
	const files = useMemo(
		() => changedFiles(edits, run.worktreePath, changes),
		[edits, run.worktreePath, changes],
	);
	const ended = step.outcome !== null;
	const report = stepReport(step, run.warnings);
	const plan = useMemo(
		() => (todos ? <StepPlan todos={todos} running={!ended} /> : null),
		[todos, ended],
	);
	const marksCommands = step.nodeType === "agent";
	const filesView = useMemo(
		() =>
			files.length > 0 ? (
				<ChangedFiles
					files={files}
					marksCommands={marksCommands}
					overlapped={changes?.overlapped === true}
					omitted={changes?.omitted ?? 0}
					title={
						<h4 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
							Changed files
							<Badge variant="secondary" className="tabular-nums">
								{files.length}
							</Badge>
						</h4>
					}
				/>
			) : null,
		[files, marksCommands, changes],
	);
	const ownArtifacts = useMemo(
		() => artifacts.filter((artifact) => artifact.stepId === step.id),
		[artifacts, step.id],
	);

	return (
		<>
			{context ? (
				<div className="min-w-0 text-xs text-muted-foreground">{context}</div>
			) : null}
			{plan}
			{step.sources && step.sources.length > 0 ? (
				<StepSources sources={step.sources} />
			) : null}
			{step.test || step.keptFrom ? null : (
				<StepTranscript
					runId={run.id}
					step={step}
					transcript={transcript}
					projectRoot={run.worktreePath}
					connecting={connecting}
					walker={run.walker}
					answerPending={answerPending}
					node={node}
				/>
			)}
			{report ? (
				<RunReport
					text={report.text}
					cut={report.cut}
					fileName={reportFileName(run.flowName)}
				/>
			) : null}
			{ended || step.nodeType === "call" ? (
				<StepSummaryView
					run={run}
					steps={steps}
					step={step}
					focus={focus}
					onSelectItem={onSelectItem}
				/>
			) : null}
			{learnings.length > 0 ? <StepLearnings notes={learnings} /> : null}
			{filesView}
			{ownArtifacts.length > 0 ? (
				<RunArtifacts
					run={run}
					steps={steps}
					artifacts={ownArtifacts}
					onShowStep={onShowStep}
					className="p-0"
				/>
			) : null}
		</>
	);
}

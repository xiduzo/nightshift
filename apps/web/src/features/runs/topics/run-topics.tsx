import { hasEnded, type RunNow, statusOf } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import { ScrollArea } from "@nightshift/ui/components/scroll-area";
import {
	Table,
	TableBody,
	TableCell,
	TableRow,
} from "@nightshift/ui/components/table";
import { cn } from "@nightshift/ui/lib/utils";
import {
	ArchiveIcon,
	ArrowRightLeftIcon,
	BookOpenIcon,
	FileStackIcon,
	FileTextIcon,
	FolderIcon,
	LogInIcon,
	NotebookPenIcon,
	ServerIcon,
	VariableIcon,
} from "lucide-react";
import { useState } from "react";
import type { Artifact, RunDetail, RunFiles, StepSummary } from "@/shared/api";
import { RunArtifacts, RunFilesList, showsRunFiles } from "../files";
import { RunReport, reportFileName, stepReport } from "../report";
import { stepLearnings } from "../story";
import type { TranscriptState } from "../transcript";
import { RunVariables, ValuePreview, variableGroups } from "../variables";
import {
	CostLine,
	EndedHero,
	EnergyLine,
	WaitedLine,
	WalkerLine,
} from "./hero-lines";
import { KeptValues, keptNow } from "./kept-topic";
import { KnowledgeBody, usedSources } from "./knowledge-topic";
import { MovesList } from "./moves-topic";
import { NotesList } from "./notes-topic";
import { RouteRows, StatusHero, useRunForecast } from "./run-forecast";
import { RunLeases } from "./run-leases";
import { RunServices } from "./run-services";
import { type RunTopic, TopicChips, TopicPanel } from "./topic-panel";

export function RunTopics({
	run,
	now,
	steps,
	artifacts,
	files,
	seen,
	transcripts,
	onShowStep,
	className,
}: {
	run: RunDetail;
	now: RunNow;
	steps: StepSummary[];
	artifacts: Artifact[];
	files?: RunFiles;
	seen: number | null;
	transcripts: ReadonlyMap<string, TranscriptState>;
	onShowStep: (stepId: string) => void;
	className?: string;
}) {
	const forecast = useRunForecast(run, steps.length);
	const [openKey, setOpenKey] = useState<string | null>(null);
	const topics = topicsOf({
		run,
		steps,
		artifacts,
		files,
		seen,
		transcripts,
		onShowStep,
	});
	const open = topics.find((topic) => topic.key === openKey) ?? null;
	const status = statusOf({ status: now.status, result: now.result });
	const close = () => setOpenKey(null);

	const lines = (
		<>
			<EnergyLine run={run} />
			<CostLine run={run} steps={steps} />
			<WaitedLine run={run} />
			<WalkerLine run={run} />
		</>
	);

	return (
		<aside
			aria-label="About the run"
			className={cn(
				"flex w-96 shrink-0 flex-col border-l xl:w-md 2xl:w-lg",
				className,
			)}
		>
			<div className="border-b p-5">
				{hasEnded(now.status) ? (
					<EndedHero
						run={run}
						status={status.key}
						word={status.word}
						steps={steps}
						onShowStep={onShowStep}
					>
						{lines}
					</EndedHero>
				) : forecast ? (
					<StatusHero
						run={run}
						forecast={forecast}
						status={status.key}
						steps={steps}
						onShowStep={onShowStep}
					>
						<div className="flex flex-col gap-0.5">{lines}</div>
					</StatusHero>
				) : (
					<div className="flex flex-col gap-0.5">{lines}</div>
				)}
			</div>
			{open ? (
				<TopicPanel topic={open} onClose={close} className="flex-1" />
			) : (
				<ScrollArea className="min-h-0 flex-1">
					{forecast && forecast.routes.length > 0 ? (
						<div className="border-b px-3 py-3">
							<RouteRows forecast={forecast} />
						</div>
					) : null}
					{run.leases.length > 0 ? (
						<div className="p-3">
							<RunLeases run={run} />
						</div>
					) : null}
				</ScrollArea>
			)}
			<div className="border-t p-5">
				<TopicChips topics={topics} open={openKey} onOpen={setOpenKey} />
			</div>
		</aside>
	);
}

function topicsOf({
	run,
	steps,
	artifacts,
	files,
	seen,
	transcripts,
	onShowStep,
}: {
	run: RunDetail;
	steps: StepSummary[];
	artifacts: Artifact[];
	files?: RunFiles;
	seen: number | null;
	transcripts: ReadonlyMap<string, TranscriptState>;
	onShowStep: (stepId: string) => void;
}): RunTopic[] {
	const inputs = Object.entries(run.inputs ?? {});
	const variables = variableGroups(run, steps).flatMap((group) => group.rows);
	const fresh =
		seen === null
			? 0
			: variables.filter(
					(row) => row.last.stepId !== null && row.last.at > seen,
				).length;
	const knowledge = usedSources(steps);
	const learned = steps.flatMap((step) =>
		stepLearnings(transcripts.get(step.id)?.items ?? []).map((note) => ({
			step,
			note,
		})),
	);
	const kept = keptNow(run);
	const reportStep = [...steps]
		.reverse()
		.find((step) => stepReport(step, run.warnings) !== null);
	const report = reportStep ? stepReport(reportStep, run.warnings) : null;
	const runFiles = run.runFolder && showsRunFiles(files) ? files : null;

	const all: (RunTopic | null)[] = [
		reportStep && report
			? {
					key: "report",
					icon: FileTextIcon,
					title: "Report",
					hint: "What this run reports to you.",
					count: null,
					tone: "plain",
					body: (
						<>
							<RunReport
								text={report.text}
								cut={report.cut}
								fileName={reportFileName(run.flowName)}
								bare
							/>
							<Button
								variant="link"
								size="xs"
								className="self-start px-0"
								onClick={() => onShowStep(reportStep.id)}
							>
								Show it in the run
							</Button>
						</>
					),
				}
			: null,
		inputs.length > 0
			? {
					key: "inputs",
					icon: LogInIcon,
					title: "Inputs",
					hint: "What this run started with. Values stay as they were at the start.",
					count: String(inputs.length),
					tone: "plain",
					body: <InputsTable inputs={inputs} />,
				}
			: null,
		knowledge.length + learned.length > 0
			? {
					key: "knowledge",
					icon: BookOpenIcon,
					title: "Knowledge",
					hint: "What the steps read, and what this run taught Night Shift.",
					count: String(knowledge.length + learned.length),
					tone: "plain",
					body: (
						<KnowledgeBody
							uses={knowledge}
							learned={learned}
							onShowStep={onShowStep}
						/>
					),
				}
			: null,
		run.services.length > 0
			? {
					key: "services",
					icon: ServerIcon,
					title: "Services",
					hint: "Programs this run started. They stop when the run ends.",
					count: String(run.services.length),
					tone: "plain",
					body: <RunServices run={run} />,
				}
			: null,
		variables.length > 0
			? {
					key: "variables",
					icon: VariableIcon,
					title: "Variables",
					hint: "Values the steps share. Open one to see each change.",
					count: fresh > 0 ? `${fresh} new` : String(variables.length),
					tone: fresh > 0 ? "new" : "plain",
					body: (
						<RunVariables
							run={run}
							steps={steps}
							onShowStep={onShowStep}
							seen={seen}
							className="gap-3 p-0"
						/>
					),
				}
			: null,
		runFiles
			? {
					key: "files",
					icon: FolderIcon,
					title: "Files",
					hint: "What the run wrote in its folder.",
					count: runFiles.here ? String(runFiles.files.length) : null,
					tone: "plain",
					body: <RunFilesList run={run} files={runFiles} />,
				}
			: null,
		artifacts.length > 0
			? {
					key: "artifacts",
					icon: FileStackIcon,
					title: "Artifacts",
					hint: "What the steps made.",
					count: String(artifacts.length),
					tone: "plain",
					body: (
						<RunArtifacts
							run={run}
							steps={steps}
							artifacts={artifacts}
							onShowStep={onShowStep}
							layout="list"
						/>
					),
				}
			: null,
		run.handOffs.length > 0
			? {
					key: "moves",
					icon: ArrowRightLeftIcon,
					title: "Moves",
					hint: "The computers this run moved to.",
					count: String(run.handOffs.length),
					tone: "plain",
					body: <MovesList run={run} onShowStep={onShowStep} />,
				}
			: null,
		kept.length > 0
			? {
					key: "kept",
					icon: ArchiveIcon,
					title: "Kept",
					hint: "Values that the next run of this flow starts with.",
					count: String(kept.length),
					tone: "plain",
					body: <KeptValues run={run} steps={steps} onShowStep={onShowStep} />,
				}
			: null,
		run.warnings.length > 0
			? {
					key: "notes",
					icon: NotebookPenIcon,
					title: "Notes",
					hint: "What to check in this run.",
					count: String(run.warnings.length),
					tone: "warn",
					body: <NotesList warnings={run.warnings} onShowStep={onShowStep} />,
				}
			: null,
	];
	return all.filter((topic): topic is RunTopic => topic !== null);
}

function InputsTable({ inputs }: { inputs: [string, unknown][] }) {
	return (
		<Table className="text-xs">
			<TableBody>
				{inputs.map(([name, value]) => (
					<TableRow key={name}>
						<TableCell className="w-28 max-w-28 truncate font-mono text-muted-foreground">
							{name}
						</TableCell>
						<TableCell className="max-w-0 truncate">
							<ValuePreview value={value} />
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

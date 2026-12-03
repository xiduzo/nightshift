import { ScrollArea } from "@nightshift/ui/components/scroll-area";
import { cn } from "@nightshift/ui/lib/utils";
import {
	BookOpenIcon,
	FileStackIcon,
	FolderIcon,
	LightbulbIcon,
	LogInIcon,
	ServerIcon,
	VariableIcon,
} from "lucide-react";
import type { Artifact, RunDetail, RunFiles, StepSummary } from "@/shared/api";
import { RunArtifacts, RunFilesList, showsRunFiles } from "../files";
import { type Source, SourceList, stepLearnings } from "../story";
import type { TranscriptState } from "../transcript";
import { RunVariables, ValueItem, variableGroups } from "../variables";
import { EnergyTopic } from "./energy-topic";
import { KeptTopic } from "./kept-topic";
import { MovesTopic } from "./moves-topic";
import { NotesTopic } from "./notes-topic";
import { RouteRows, StatusHero, useRunForecast } from "./run-forecast";
import { RunServices } from "./run-services";
import { ItemRow, Topic } from "./topic";
import { hasWaits, WaitsTopic } from "./waits-topic";

export function RunTopics({
	run,
	steps,
	artifacts,
	files,
	seen,
	transcripts,
	onShowStep,
	className,
}: {
	run: RunDetail;
	steps: StepSummary[];
	artifacts: Artifact[];
	files?: RunFiles;
	seen: number | null;
	transcripts: ReadonlyMap<string, TranscriptState>;
	onShowStep: (stepId: string) => void;
	className?: string;
}) {
	const forecast = useRunForecast(run, steps.length);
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
	const read = knowledge.filter((use) => use.source.read).length;
	const absent = [
		hasWaits(run) ? null : "waits",
		run.handOffs.length > 0 ? null : "moves",
		run.services.length > 0 ? null : "services",
		run.warnings.length > 0 ? null : "notes",
	].filter((word): word is string => word !== null);

	return (
		<aside
			aria-label="About the run"
			className={cn("flex w-96 shrink-0 flex-col border-l", className)}
		>
			<ScrollArea className="min-h-0 flex-1">
				<div className="flex flex-col gap-1 p-3">
					{forecast ? (
						<>
							<StatusHero run={run} forecast={forecast} />
							<RouteRows forecast={forecast} />
						</>
					) : null}
					<Topic
						icon={LogInIcon}
						title="Inputs"
						count={inputs.length > 0 ? inputs.length : undefined}
						summary={
							inputs.length > 0
								? inputs.map(([name]) => name).join(" · ")
								: "none"
						}
						defaultOpen={false}
					>
						{inputs.length > 0
							? inputs.map(([name, value]) => (
									<ValueItem key={name} name={name} value={value} />
								))
							: null}
					</Topic>
					<WaitsTopic run={run} />
					<EnergyTopic run={run} />
					<Topic
						icon={VariableIcon}
						title="Variables"
						count={variables.length > 0 ? variables.length : undefined}
						badge={
							fresh > 0 ? { label: `${fresh} new`, tone: "new" } : undefined
						}
						summary={variables.length > 0 ? undefined : "none"}
					>
						{variables.length > 0 ? (
							<RunVariables
								run={run}
								steps={steps}
								onShowStep={onShowStep}
								className="gap-2 p-0"
							/>
						) : null}
					</Topic>
					{run.runFolder ? (
						<Topic
							icon={FolderIcon}
							title="Files"
							count={
								files?.here && files.files.length > 0
									? files.files.length
									: undefined
							}
							summary={showsRunFiles(files) ? undefined : "none yet"}
							defaultOpen={false}
						>
							{showsRunFiles(files) ? (
								<RunFilesList run={run} files={files} />
							) : null}
						</Topic>
					) : null}
					<Topic
						icon={BookOpenIcon}
						title="Knowledge"
						count={
							knowledge.length + learned.length > 0
								? knowledge.length + learned.length
								: undefined
						}
						badge={
							learned.length > 0
								? { label: `${learned.length} learned`, tone: "new" }
								: undefined
						}
						summary={
							knowledge.length + learned.length > 0
								? [
										knowledge.length > 0 ? `${read} read` : null,
										learned.length > 0 ? `${learned.length} learned` : null,
									]
										.filter(Boolean)
										.join(" · ")
								: "none yet"
						}
						defaultOpen={learned.length > 0}
					>
						{knowledge.length + learned.length > 0 ? (
							<>
								{learned.map(({ step, note }, index) => (
									<ItemRow
										key={`${step.id}-${index}`}
										icon={LightbulbIcon}
										title={note}
										place={
											<>
												learned by{" "}
												<button
													type="button"
													className="rounded-sm font-mono underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
													onClick={() => onShowStep(step.id)}
												>
													{step.nodeId}
												</button>
											</>
										}
										trail="proposed"
									/>
								))}
								{knowledge.length > 0 ? (
									<SourceList
										sources={knowledge.map((use) => use.source)}
										note={(source) => (
											<StepLinks
												steps={
													knowledge.find(
														(use) => use.source.path === source.path,
													)?.steps ?? []
												}
												onShowStep={onShowStep}
											/>
										)}
									/>
								) : null}
							</>
						) : null}
					</Topic>
					<KeptTopic run={run} />
					<Topic
						icon={FileStackIcon}
						title="Artifacts"
						count={artifacts.length > 0 ? artifacts.length : undefined}
						summary={artifacts.length > 0 ? undefined : "none yet"}
					>
						{artifacts.length > 0 ? (
							<RunArtifacts
								run={run}
								steps={steps}
								artifacts={artifacts}
								onShowStep={onShowStep}
								layout="table"
							/>
						) : null}
					</Topic>
					<MovesTopic run={run} onShowStep={onShowStep} />
					{run.services.length > 0 ? (
						<Topic
							icon={ServerIcon}
							title="Services"
							count={run.services.length}
						>
							<RunServices run={run} />
						</Topic>
					) : null}
					<NotesTopic warnings={run.warnings} onShowStep={onShowStep} />
					{absent.length > 0 ? (
						<p className="px-2 pt-2 text-xs text-muted-foreground">
							{sentenceOf(absent)} show here when the run has them.
						</p>
					) : null}
				</div>
			</ScrollArea>
		</aside>
	);
}

function sentenceOf(words: string[]): string {
	const text =
		words.length === 1
			? words[0]
			: `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
	return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function StepLinks({
	steps,
	onShowStep,
}: {
	steps: StepSummary[];
	onShowStep: (stepId: string) => void;
}) {
	return (
		<span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
			{steps.map((step) => (
				<button
					key={step.id}
					type="button"
					className="rounded-sm font-mono underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
					onClick={() => onShowStep(step.id)}
				>
					{step.nodeId}
				</button>
			))}
		</span>
	);
}

function usedSources(
	steps: StepSummary[],
): { source: Source; steps: StepSummary[] }[] {
	const byPath = new Map<string, { source: Source; steps: StepSummary[] }>();
	for (const step of steps) {
		for (const source of step.sources ?? []) {
			const use = byPath.get(source.path);
			if (!use) {
				byPath.set(source.path, { source, steps: [step] });
				continue;
			}
			if (source.read && !use.source.read) use.source = source;
			if (!use.steps.includes(step)) use.steps.push(step);
		}
	}
	return [...byPath.values()];
}

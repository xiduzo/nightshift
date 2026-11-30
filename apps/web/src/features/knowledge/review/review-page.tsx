import { type NoteScope, type ReviewTask, taskLine } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
} from "@nightshift/ui/components/field";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemGroup,
} from "@nightshift/ui/components/item";
import { Kbd } from "@nightshift/ui/components/kbd";
import { Progress } from "@nightshift/ui/components/progress";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	CheckCircle2Icon,
	FileX2Icon,
	NetworkIcon,
	SearchXIcon,
	SkipForwardIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import { ErrorAlert, toastFailure } from "@/shared/failure";
import { formatRelative } from "@/shared/format";
import { fileNameOf } from "../files";
import { KnowledgeSection, type Review, useKnowledge } from "../layout";
import { knowledgeMutations } from "../queries";
import { useScopeFlows } from "../scope";
import { SyncNowButton } from "../sources";
import { LearningCard } from "./learning-card";
import { learningKeep } from "./learning-words";

const NEXT_SHOWN = 5;

export function KnowledgeReviewPage() {
	return (
		<KnowledgeSection
			title="Review"
			description="What waits for you. Keep what agents learned, and fix what they could not find."
		>
			<div className="flex flex-col gap-6">
				<ReviewQueue />
				<LearnFromRuns />
			</div>
		</KnowledgeSection>
	);
}

type LearningMode = ReturnType<
	typeof useKnowledge
>["knowledge"]["learningMode"];

const LEARNING_MODES: readonly {
	mode: LearningMode;
	name: string;
	does: string;
}[] = [
	{ mode: "off", name: "Off", does: "Night Shift learns nothing from runs." },
	{
		mode: "ask",
		name: "Ask me",
		does: "When a run needed a fix or your answer, Night Shift proposes what to learn. You keep or delete each note.",
	},
	{
		mode: "auto",
		name: "Automatic",
		does: "Night Shift tries what it learns from runs. Only the notes that need you wait here.",
	},
];

function LearnFromRuns() {
	const { projectId, knowledge } = useKnowledge();
	const id = useId();
	const set = useMutation(
		knowledgeMutations.setLearningMode({
			onError: toastFailure("The change was not saved"),
		}),
	);
	const chosen = set.isPending
		? (set.variables?.mode ?? knowledge.learningMode)
		: knowledge.learningMode;
	return (
		<Field
			orientation="horizontal"
			className="mx-auto w-full max-w-3xl rounded-xl border p-4"
		>
			<FieldContent>
				<FieldLabel id={id}>Learn from runs</FieldLabel>
				<FieldDescription>
					{LEARNING_MODES.find((each) => each.mode === chosen)?.does}
				</FieldDescription>
			</FieldContent>
			<ToggleGroup
				variant="outline"
				size="sm"
				spacing={0}
				aria-labelledby={id}
				value={[chosen]}
				disabled={!knowledge.can.startRuns || set.isPending}
				onValueChange={(value) => {
					const mode = LEARNING_MODES.find((each) => each.mode === value[0]);
					if (mode && mode.mode !== chosen) {
						set.mutate({ projectId, mode: mode.mode });
					}
				}}
			>
				{LEARNING_MODES.map(({ mode, name }) => (
					<ToggleGroupItem
						key={mode}
						value={mode}
						className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
					>
						{name}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
		</Field>
	);
}

function ReviewQueue() {
	const { projectId, knowledge, review, openFile, addSource } = useKnowledge();
	const navigate = useNavigate();
	const can = knowledge.can;
	const fileCount = knowledge.files.length;
	const onShowOnMap = (node: string) =>
		void navigate({
			to: "/projects/$projectId/knowledge/map",
			params: { projectId },
			search: { node },
		});
	const { queue, total } = review;
	const current = queue[0];
	const mayDecide = can.startRuns;
	const scopeFlows = useScopeFlows(projectId);
	const [places, setPlaces] = useState<ReadonlyMap<string, NoteScope>>(
		new Map(),
	);
	const learningTask = current?.kind === "learning" ? current : null;
	const chosen = (learningTask && places.get(learningTask.id)) ?? null;
	const keep = useMemo(
		() =>
			learningTask
				? learningKeep(learningTask.learning, scopeFlows.flows, chosen)
				: null,
		[learningTask, scopeFlows.flows, chosen],
	);
	const settleLearning = (decision: "keep" | "delete") => {
		if (!learningTask || !keep) return;
		if (decision === "keep" && !keep.mayKeep) return;
		review.settle(learningTask, decision, {
			said: decision === "keep" ? keep.words.kept : keep.words.deleted,
			...(chosen ? { scope: chosen } : {}),
		});
	};

	useEffect(() => {
		if (!current) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest("input, textarea, select, [role='dialog']")) return;
			if (event.key === "s") review.putOff(current.id);
			if (current.kind !== "learning" || !mayDecide) return;
			if (event.key === "k") settleLearning("keep");
			if (event.key === "d") settleLearning("delete");
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	if (review.error) {
		return (
			<ErrorAlert title="The learnings did not load" error={review.error} />
		);
	}
	if (review.loading) return <Skeleton className="h-56 w-full" />;
	if (!current) {
		return (
			<Empty className="border py-16">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<CheckCircle2Icon aria-hidden="true" />
					</EmptyMedia>
					<EmptyTitle>Nothing to review</EmptyTitle>
					<EmptyDescription>
						When an agent or a run teaches Night Shift something, it shows here.
						You keep it or delete it.
					</EmptyDescription>
				</EmptyHeader>
				{fileCount > 0 ? (
					<EmptyContent>
						<Button
							variant="outline"
							nativeButton={false}
							render={
								<Link
									to="/projects/$projectId/knowledge/files"
									params={{ projectId }}
								/>
							}
						>
							Open files
						</Button>
					</EmptyContent>
				) : null}
			</Empty>
		);
	}
	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
			<div className="flex items-center gap-3">
				<Progress
					value={total > 0 ? ((total - queue.length) / total) * 100 : 0}
					aria-label="Review progress"
					className="h-1.5 flex-1"
				/>
				<span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
					{queue.length} left
				</span>
			</div>
			<TaskCard
				projectId={projectId}
				task={current}
				review={review}
				mayDecide={mayDecide}
				onOpenFile={openFile}
				onAddSource={addSource}
				onShowOnMap={onShowOnMap}
				learningCard={(task, later, onMap) =>
					keep ? (
						<LearningCard
							task={task}
							review={review}
							keep={keep}
							chosen={chosen}
							onChoose={(scope) =>
								setPlaces((now) => {
									const next = new Map(now);
									if (scope) next.set(task.id, scope);
									else next.delete(task.id);
									return next;
								})
							}
							scopeFlows={scopeFlows}
							mayDecide={mayDecide}
							onKeep={() => settleLearning("keep")}
							onDelete={() => settleLearning("delete")}
							onMap={onMap}
							later={later}
						/>
					) : null
				}
			/>
			{queue.length > 1 ? (
				<div className="flex flex-col gap-1">
					<h3 className="text-sm font-medium text-muted-foreground">Next</h3>
					<ItemGroup className="gap-1">
						{queue.slice(1, NEXT_SHOWN + 1).map((task) => (
							<Item
								key={task.id}
								size="xs"
								variant="muted"
								render={
									<button
										type="button"
										className="text-left"
										onClick={() => review.bringForward(task.id)}
									/>
								}
							>
								<ItemContent>
									<ItemDescription className="line-clamp-1">
										{taskLine(task)}
									</ItemDescription>
								</ItemContent>
							</Item>
						))}
					</ItemGroup>
				</div>
			) : null}
		</div>
	);
}

function TaskCard({
	projectId,
	task,
	review,
	mayDecide,
	onOpenFile,
	onAddSource,
	onShowOnMap,
	learningCard,
}: {
	projectId: string;
	task: ReviewTask;
	review: Review;
	mayDecide: boolean;
	onOpenFile: (path: string) => void;
	onAddSource: (() => void) | undefined;
	onShowOnMap: (node: string) => void;
	learningCard: (
		task: Extract<ReviewTask, { kind: "learning" }>,
		later: ReactNode,
		onMap: ReactNode,
	) => ReactNode;
}) {
	const later = (
		<Button
			variant="ghost"
			className="ml-auto"
			onClick={() => review.putOff(task.id)}
		>
			<SkipForwardIcon data-icon="inline-start" />
			Later
			<Kbd>S</Kbd>
		</Button>
	);
	const { node } = task;
	const onMap = node ? (
		<Button variant="ghost" onClick={() => onShowOnMap(node)}>
			<NetworkIcon data-icon="inline-start" />
			Show on map
		</Button>
	) : null;
	switch (task.kind) {
		case "learning":
			return learningCard(task, later, onMap);
		case "source":
			return (
				<SourceTask
					projectId={projectId}
					task={task}
					mayDecide={mayDecide}
					later={later}
				/>
			);
		case "question":
			return (
				<Card>
					<CardHeader>
						<CardDescription className="flex flex-wrap items-center gap-x-2">
							<SearchXIcon aria-hidden="true" className="size-4" />
							Agents searched for this and found nothing ·{" "}
							{formatRelative(task.question.lastAt)}
						</CardDescription>
						<CardTitle className="text-lg">{task.question.query}</CardTitle>
					</CardHeader>
					<CardFooter className="flex-wrap gap-2">
						{onAddSource ? (
							<Button onClick={onAddSource}>Add a source for this</Button>
						) : null}
						<Button variant="outline" onClick={() => review.dismiss(task.id)}>
							Not important
						</Button>
						{later}
					</CardFooter>
				</Card>
			);
		case "unused":
			return (
				<Card>
					<CardHeader>
						<CardDescription className="flex flex-wrap items-center gap-x-2">
							<FileX2Icon aria-hidden="true" className="size-4" />
							No run used these files lately
						</CardDescription>
						<CardTitle className="text-lg">
							{task.files.length} {task.files.length === 1 ? "file" : "files"}{" "}
							may not be worth syncing
						</CardTitle>
					</CardHeader>
					<CardContent className="flex flex-wrap gap-1">
						{task.files.slice(0, 12).map((file) => (
							<Badge
								key={file.path}
								variant="outline"
								render={
									<button
										type="button"
										title={file.path}
										onClick={() => onOpenFile(file.path)}
									/>
								}
							>
								<span className="max-w-64 truncate">
									{fileNameOf(file.path)}
								</span>
							</Badge>
						))}
						{task.files.length > 12 ? (
							<Badge variant="secondary">
								and {task.files.length - 12} more
							</Badge>
						) : null}
					</CardContent>
					<CardFooter className="flex-wrap gap-2">
						<Button variant="outline" onClick={() => review.dismiss(task.id)}>
							Keep syncing them
						</Button>
						{later}
					</CardFooter>
				</Card>
			);
	}
}

function SourceTask({
	projectId,
	task,
	mayDecide,
	later,
}: {
	projectId: string;
	task: Extract<ReviewTask, { kind: "source" }>;
	mayDecide: boolean;
	later: ReactNode;
}) {
	const { sync } = task;
	return (
		<Card>
			<CardHeader>
				<CardDescription className="flex flex-wrap items-center gap-x-2">
					<TriangleAlertIcon aria-hidden="true" className="size-4" />
					{sync.health === "failed"
						? "The last sync failed"
						: "This source has not synced in a week"}
					{sync.lastRun ? (
						<>
							·
							<Link
								to="/runs/$runId"
								params={{ runId: sync.lastRun.id }}
								className="underline underline-offset-2"
							>
								Open run
							</Link>
						</>
					) : null}
				</CardDescription>
				<CardTitle className="text-lg">{sync.flow}</CardTitle>
			</CardHeader>
			<CardFooter className="flex-wrap gap-2">
				{mayDecide ? <SyncNowButton projectId={projectId} sync={sync} /> : null}
				{later}
			</CardFooter>
		</Card>
	);
}

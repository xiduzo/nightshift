import { scopeWords } from "@nightshift/client";
import {
	Alert,
	AlertAction,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { Button } from "@nightshift/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	ArchiveIcon,
	ArchiveRestoreIcon,
	CheckIcon,
	CircleCheckIcon,
	CopyIcon,
	EllipsisIcon,
	FlaskConicalIcon,
	type LucideIcon,
	MoonIcon,
} from "lucide-react";
import { ErrorAlert } from "@/shared/failure";
import { PageSection } from "@/shared/page";
import {
	type NoteActions,
	progressLine,
	retireReason,
	type TrialNote,
} from "../notes";
import { knowledgeQueries } from "../queries";
import type { ScopeFlows } from "../scope";
import {
	type LearnedLine,
	type LearnedNotes,
	learnedLines,
	saysTheSame,
} from "./overview-words";

const TRIAL_SHOWN = 5;

const LINE_ICONS: Record<LearnedLine["kind"], LucideIcon> = {
	learned: FlaskConicalIcon,
	proved: CircleCheckIcon,
	restored: ArchiveRestoreIcon,
	retired: ArchiveIcon,
	same: CopyIcon,
};

export function LearningOff({ projectId }: { projectId: string }) {
	return (
		<Alert>
			<MoonIcon />
			<AlertTitle>Learning is off</AlertTitle>
			<AlertDescription>
				Night Shift learns nothing from the runs of this project. Turn it on in
				Settings.
			</AlertDescription>
			<AlertAction>
				<Button
					size="sm"
					variant="outline"
					nativeButton={false}
					render={
						<Link
							to="/projects/$projectId/knowledge/settings"
							params={{ projectId }}
						/>
					}
				>
					Open Settings
				</Button>
			</AlertAction>
		</Alert>
	);
}

export function WhatNightShiftLearned({
	projectId,
	off,
	mayDecide,
	scopeFlows,
	actions,
}: {
	projectId: string;
	off: boolean;
	mayDecide: boolean;
	scopeFlows: ScopeFlows;
	actions: NoteActions;
}) {
	const learned = useQuery(knowledgeQueries.learned(projectId));
	const data = learned.data;
	const lines = data ? learnedLines(data) : [];
	if (off && lines.length === 0) return null;
	return (
		<PageSection
			title="What Night Shift learned"
			description={data ? `In the last ${data.days} days.` : undefined}
		>
			{!data ? (
				learned.error ? (
					<ErrorAlert
						title="What Night Shift learned did not load"
						error={learned.error}
					/>
				) : (
					<Skeleton className="h-24 w-full rounded-xl" />
				)
			) : lines.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					Nothing new. Night Shift learns when a run needed a fix or your
					answer.
				</p>
			) : (
				<ItemGroup className="gap-2">
					{lines.map(({ kind, text }) => {
						const Icon = LINE_ICONS[kind];
						return (
							<Item key={kind} variant="muted" size="sm" role="listitem">
								<ItemMedia variant="icon">
									<Icon aria-hidden="true" />
								</ItemMedia>
								<ItemContent>
									<ItemTitle className="line-clamp-none font-normal">
										{text}
									</ItemTitle>
								</ItemContent>
								{kind === "same" ? (
									<ItemActions>
										<Button
											size="sm"
											variant="ghost"
											nativeButton={false}
											render={
												<Link
													to="/projects/$projectId/knowledge/notes"
													params={{ projectId }}
												/>
											}
										>
											Open Notes
										</Button>
									</ItemActions>
								) : null}
							</Item>
						);
					})}
					{data.retired
						.filter((note) => !saysTheSame(note))
						.map((note) => (
							<RetiredRow
								key={`${note.file}:${note.id}`}
								note={note}
								mayDecide={mayDecide}
								scopeFlows={scopeFlows}
								actions={actions}
							/>
						))}
				</ItemGroup>
			)}
		</PageSection>
	);
}

function RetiredRow({
	note,
	mayDecide,
	scopeFlows,
	actions,
}: {
	note: LearnedNotes["retired"][number];
	mayDecide: boolean;
	scopeFlows: ScopeFlows;
	actions: NoteActions;
}) {
	return (
		<Item variant="outline" size="sm" role="listitem">
			<ItemContent>
				<ItemTitle className="line-clamp-none font-normal whitespace-pre-wrap">
					{note.text}
				</ItemTitle>
				<ItemDescription className="line-clamp-none">
					{[
						retireReason(note.reason) ?? "Retired.",
						scopeWords(note.scope, scopeFlows.flows),
					].join(" · ")}
				</ItemDescription>
			</ItemContent>
			{mayDecide ? (
				<ItemActions>
					<Button
						size="sm"
						variant="ghost"
						disabled={actions.restoring(note)}
						onClick={() => actions.restore(note)}
					>
						Undo
					</Button>
				</ItemActions>
			) : null}
		</Item>
	);
}

export function OnTrialNow({
	projectId,
	scopeFlows,
	actions,
}: {
	projectId: string;
	scopeFlows: ScopeFlows;
	actions: NoteActions;
}) {
	const trial = useQuery(knowledgeQueries.trial(projectId));
	const notes = trial.data ?? [];
	const [first] = notes;
	if (!first) return null;
	return (
		<PageSection
			title="On trial now"
			description={`Night Shift decides after ${first.progress.runsNeeded} runs with the note, on ${first.progress.daysNeeded} days or more. A note stays when a step says that it helped.`}
			actions={
				notes.length > TRIAL_SHOWN ? (
					<Button
						variant="ghost"
						size="sm"
						nativeButton={false}
						render={
							<Link
								to="/projects/$projectId/knowledge/notes"
								params={{ projectId }}
							/>
						}
					>
						All {notes.length} notes
					</Button>
				) : null
			}
		>
			<ItemGroup className="gap-2">
				{notes.slice(0, TRIAL_SHOWN).map((note) => (
					<TrialRow
						key={`${note.file}:${note.id}`}
						note={note}
						scopeFlows={scopeFlows}
						actions={actions}
					/>
				))}
			</ItemGroup>
		</PageSection>
	);
}

function TrialRow({
	note,
	scopeFlows,
	actions,
}: {
	note: TrialNote;
	scopeFlows: ScopeFlows;
	actions: NoteActions;
}) {
	const busy = actions.keeping(note) || actions.retiring(note);
	return (
		<Item variant="outline" size="sm" role="listitem">
			<ItemContent>
				<ItemTitle className="line-clamp-none font-normal whitespace-pre-wrap">
					{note.text}
				</ItemTitle>
				<ItemDescription className="line-clamp-none tabular-nums">
					{[
						scopeWords(note.scope, scopeFlows.flows),
						progressLine(note.progress),
					].join(" · ")}
				</ItemDescription>
			</ItemContent>
			{note.mayDecide ? (
				<ItemActions>
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<Button
									variant="ghost"
									size="icon-sm"
									disabled={busy}
									aria-label="Keep or retire this note"
								/>
							}
						>
							<EllipsisIcon aria-hidden="true" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem onClick={() => actions.keep(note)}>
								<CheckIcon aria-hidden="true" />
								Keep note
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => actions.retire(note)}>
								<ArchiveIcon aria-hidden="true" />
								Retire note
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</ItemActions>
			) : null}
		</Item>
	);
}

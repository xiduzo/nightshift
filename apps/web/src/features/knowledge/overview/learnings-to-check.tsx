import {
	ASK_A_MEMBER,
	askWords,
	type NoteScope,
	type NoteToCheck,
	scopeGoneWords,
	scopeKnown,
	scopeWords,
	useCheckNotes,
} from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
} from "@nightshift/ui/components/card";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Progress } from "@nightshift/ui/components/progress";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	CheckCheckIcon,
	CheckIcon,
	PencilIcon,
	SkipForwardIcon,
	XIcon,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/shared/api";
import { ErrorAlert } from "@/shared/failure";
import { formatRelative } from "@/shared/format";
import { PageSection } from "@/shared/page";
import { knowledgeQueries } from "../queries";
import { ScopePicker, useScopeFlows } from "../scope";

/** A note's key: its file and its text. */
const noteKey = (note: Pick<NoteToCheck, "learningId" | "note">) =>
	`${note.learningId}:${note.note}`;

/**
 * The learnings that wait in a project, one note at a time, as the inbox
 * shows Gates: the count, the progress of this visit, and what comes next.
 * True keeps a note, Not true deletes it, Change it tells one in its place.
 * Later puts a note after the others for this visit. Each answer goes out at
 * once. One that fails comes back, with a toast that says why. A note says
 * where it applies, and a person can choose another place before a keep.
 */
export function useNotesToCheck(projectId: string) {
	const learnings = useQuery(knowledgeQueries.learnings(projectId));
	const [later, setLater] = useState<string[]>([]);
	const [checked, setChecked] = useState(0);
	const scopeFlows = useScopeFlows(projectId);
	// Where the person chose to keep a note, by its key. No entry: where it was proposed for.
	const [chosen, setChosen] = useState<ReadonlyMap<string, NoteScope>>(
		new Map(),
	);
	const failed = useCallback(
		({
			title,
			message,
			note,
		}: {
			title: string;
			message: string;
			note: NoteToCheck | null;
		}) => {
			toast.error(`${title}: ${message}`);
			// The note comes back: it no longer counts as checked.
			if (note) setChecked((now) => Math.max(0, now - 1));
		},
		[],
	);
	const check = useCheckNotes(orpc, { onFailed: failed });

	const waiting = useMemo(
		() => check.waiting(learnings.data ?? []),
		[check, learnings.data],
	);
	const queue = useMemo(
		() => [
			...waiting.filter((note) => !later.includes(noteKey(note))),
			...waiting.filter((note) => later.includes(noteKey(note))),
		],
		[waiting, later],
	);
	const runOf = useMemo(
		() =>
			new Map(
				(learnings.data ?? []).map((learning) => [learning.id, learning.runId]),
			),
		[learnings.data],
	);

	return {
		loading: learnings.isLoading,
		error: learnings.error,
		queue,
		/** Answered this visit. */
		checked,
		/** This visit's notes: those answered and those that wait. */
		total: checked + waiting.length,
		laterCount: later.filter((key) =>
			waiting.some((note) => noteKey(note) === key),
		).length,
		runOf: (note: NoteToCheck) => runOf.get(note.learningId) ?? null,
		scopeFlows,
		/**
		 * Where a keep puts the note: what the person chose, else where it
		 * was proposed for. Null: the project no longer has that flow or
		 * step, so the person must choose.
		 */
		scopeOf: (note: NoteToCheck): NoteScope | null =>
			chosen.get(noteKey(note)) ??
			(scopeKnown(note.scope, scopeFlows.flows) ? note.scope : null),
		chooseScope: (note: NoteToCheck, scope: NoteScope | null) =>
			setChosen((now) => {
				const next = new Map(now);
				if (scope) next.set(noteKey(note), scope);
				else next.delete(noteKey(note));
				return next;
			}),
		settle: (note: NoteToCheck, decision: "keep" | "delete") => {
			setChecked((now) => now + 1);
			check.settle(note, decision, chosen.get(noteKey(note)));
		},
		/** Keeps the person's note where `scope` says, in place of `replaces` when given. */
		tell: (input: {
			note: string;
			replaces?: NoteToCheck;
			scope?: NoteScope;
		}) => {
			// A change checks the note it replaces. A failure takes it back.
			if (input.replaces) setChecked((now) => now + 1);
			return check.tell({ projectId, ...input });
		},
		telling: check.telling,
		putOff: (note: NoteToCheck) =>
			setLater((now) => [
				...now.filter((key) => key !== noteKey(note)),
				noteKey(note),
			]),
	};
}

export type NotesToCheck = ReturnType<typeof useNotesToCheck>;

/**
 * Learnings to check: the one note that waits, as a card. The answers and
 * the progress of this visit sit in the footer of the page
 * (`LearningsFooter`), so they stay in reach under a long note.
 */
export function LearningsToCheck({ notes }: { notes: NotesToCheck }) {
	const current = notes.queue[0];
	return (
		<PageSection title="Learnings to check">
			{notes.loading ? (
				<Skeleton className="h-32 w-full rounded-xl" />
			) : notes.error && !current ? (
				<ErrorAlert title="The learnings did not load" error={notes.error} />
			) : current ? (
				<NoteCard
					key={noteKey(current)}
					note={current}
					notes={notes}
					runId={notes.runOf(current)}
				/>
			) : (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<CheckCheckIcon aria-hidden="true" />
						</EmptyMedia>
						<EmptyTitle>
							{notes.total === 0 ? "Nothing to check" : "All checked"}
						</EmptyTitle>
						<EmptyDescription>
							{notes.total === 0
								? "When an agent learns something, you check it here."
								: "Agents read what you kept from their next run."}
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
		</PageSection>
	);
}

/** A text of a note in a box, under a line that says what it is. */
function NoteBox({ label, text }: { label: string; text: string }) {
	return (
		<div className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-3 text-sm">
			<span className="text-xs text-muted-foreground">{label}</span>
			<p className="whitespace-pre-wrap">{text}</p>
		</div>
	);
}

/** Where the note applies when it is kept, with the choice of another place. */
function AppliesTo({
	note,
	notes,
}: {
	note: NoteToCheck;
	notes: NotesToCheck;
}) {
	const { flows } = notes.scopeFlows;
	const scope = notes.scopeOf(note);
	return (
		<div className="flex flex-col gap-1.5 text-sm">
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-muted-foreground">Applies to</span>
				{note.mayDecide ? (
					<ScopePicker
						value={scope}
						onChange={(next) => notes.chooseScope(note, next)}
						scopeFlows={notes.scopeFlows}
						emptyLabel="Choose where it applies"
					/>
				) : (
					<span>{scopeWords(note.scope, flows)}</span>
				)}
			</div>
			{scope === null ? (
				<p className="text-destructive">
					{scopeGoneWords(note.scope, flows)} Choose where this note applies.
				</p>
			) : null}
		</div>
	);
}

function NoteCard({
	note,
	notes,
	runId,
}: {
	note: NoteToCheck;
	notes: NotesToCheck;
	runId: string | null;
}) {
	const { ask } = note;
	const kept = note.nearTo.find((near) => near.kept);
	const waits = note.nearTo.find((near) => !near.kept);
	return (
		<Card>
			<CardHeader>
				<CardDescription className="tabular-nums">
					Learned {formatRelative(note.proposedAt)}
					{runId ? (
						<>
							{" · "}
							<Link
								to="/runs/$runId"
								params={{ runId }}
								className="underline underline-offset-2"
							>
								Open run
							</Link>
						</>
					) : null}
				</CardDescription>
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				{ask.kind === "replaces" ? (
					<>
						<NoteBox label="The note you kept" text={ask.kept} />
						<div className="flex flex-col gap-1">
							<span className="text-xs text-muted-foreground">
								The new note
							</span>
							<p className="text-base whitespace-pre-wrap">{note.note}</p>
						</div>
						<AppliesTo note={note} notes={notes} />
					</>
				) : ask.kind === "retires" ? (
					<>
						<NoteBox label="The note you kept" text={ask.kept} />
						<div className="flex flex-col gap-1">
							<span className="text-xs text-muted-foreground">
								Why to retire it
							</span>
							<p className="text-base whitespace-pre-wrap">{note.note}</p>
						</div>
					</>
				) : ask.kind === "gone" ? (
					<>
						<p className="text-base whitespace-pre-wrap">{note.note}</p>
						<p className="text-sm text-muted-foreground">
							{ask.was === "replaces"
								? "This note was to replace a note you kept. That note is no longer there."
								: "This was a reason to retire a note you kept. That note is no longer there."}
						</p>
					</>
				) : (
					<>
						<p className="text-base whitespace-pre-wrap">{note.note}</p>
						{kept ? (
							<NoteBox label="You kept this before" text={kept.note} />
						) : waits ? (
							<p className="text-sm text-muted-foreground">
								Close to a note that also waits: “{waits.note}”
							</p>
						) : null}
						<AppliesTo note={note} notes={notes} />
					</>
				)}
			</CardContent>
		</Card>
	);
}

/**
 * The sticky footer of the Knowledge overview while a note waits: the
 * progress of this visit, the question, and the answers.
 */
export function LearningsFooter({
	notes,
	onAnswer,
	onChange,
}: {
	notes: NotesToCheck;
	onAnswer: (note: NoteToCheck, decision: "keep" | "delete") => void;
	/** Change it: the person writes the note in the box. */
	onChange: (note: NoteToCheck) => void;
}) {
	const note = notes.queue[0];
	if (!note) return null;
	const kept = note.nearTo.some((near) => near.kept);
	const words = askWords(note.ask);
	// A new note and a note that replaces one are kept somewhere: that place must be chosen.
	const noPlace = note.ask.kind !== "retires" && notes.scopeOf(note) === null;
	const left = notes.queue.length;
	const later = (
		<Button variant="ghost" onClick={() => notes.putOff(note)}>
			<SkipForwardIcon data-icon="inline-start" />
			Later
		</Button>
	);
	const change = (
		<Button variant="outline" onClick={() => onChange(note)}>
			<PencilIcon data-icon="inline-start" />
			Change it
		</Button>
	);
	return (
		<section
			aria-label="Answer the learning"
			className="sticky bottom-0 z-10 -mx-4 mt-auto -mb-4 border-t bg-background/95 px-4 pt-3 pb-4 backdrop-blur supports-backdrop-filter:bg-background/80 md:-mx-6 md:-mb-6 md:px-6"
		>
			<div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
				<div className="flex items-center gap-3">
					<Progress
						value={(notes.checked / Math.max(1, notes.total)) * 100}
						aria-label="Learnings checked"
						className="h-1 flex-1"
					/>
					<span className="shrink-0 text-xs text-muted-foreground tabular-nums">
						{notes.checked + 1} of {notes.total} · {left} left
						{notes.laterCount > 0 ? ` · ${notes.laterCount} for later` : ""}
					</span>
				</div>
				{!note.mayDecide ? (
					<div className="flex flex-wrap items-center gap-2">
						<p className="mr-auto text-sm text-muted-foreground">
							{ASK_A_MEMBER}
						</p>
						{later}
					</div>
				) : words ? (
					<div className="flex flex-wrap items-center gap-2">
						<p className="mr-auto text-sm font-medium">{words.question}</p>
						{words.keep ? (
							<Button disabled={noPlace} onClick={() => onAnswer(note, "keep")}>
								{words.keep}
							</Button>
						) : null}
						<Button variant="outline" onClick={() => onAnswer(note, "delete")}>
							{words.other}
						</Button>
						{later}
					</div>
				) : (
					<div className="flex flex-wrap items-center gap-2">
						<p className="mr-auto text-sm font-medium">
							{kept ? "These are close. Which is right?" : "Is this true?"}
						</p>
						{kept ? (
							<>
								<Button
									disabled={noPlace}
									onClick={() => onAnswer(note, "keep")}
								>
									Both are right
								</Button>
								<Button
									variant="outline"
									onClick={() => onAnswer(note, "delete")}
								>
									Only the kept one
								</Button>
								{change}
							</>
						) : (
							<>
								<Button
									disabled={noPlace}
									onClick={() => onAnswer(note, "keep")}
								>
									<CheckIcon data-icon="inline-start" />
									True
								</Button>
								{change}
								<Button
									variant="outline"
									onClick={() => onAnswer(note, "delete")}
								>
									<XIcon data-icon="inline-start" />
									Not true
								</Button>
							</>
						)}
						{later}
					</div>
				)}
			</div>
		</section>
	);
}

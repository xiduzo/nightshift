import {
	ASK_A_MEMBER,
	type NoteAsk,
	type NoteScope,
	type ReviewTask,
	scopeGoneWords,
	scopeWords,
} from "@nightshift/client";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
} from "@nightshift/ui/components/card";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Kbd } from "@nightshift/ui/components/kbd";
import { Link } from "@tanstack/react-router";
import { CheckIcon, CopyIcon, LightbulbIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { formatRelative } from "@/shared/format";
import type { Review } from "../layout";
import { type ScopeFlows, ScopePicker } from "../scope";
import {
	closeNotesShown,
	closeNotesTitle,
	type ShownCloseNote,
} from "./close-notes-words";
import type { LearningKeep } from "./learning-words";

/** The notes close to one note, so a person can compare them. */
function CloseNotes({
	notes,
	onShow,
}: {
	notes: readonly ShownCloseNote[];
	onShow: (taskId: string) => void;
}) {
	if (notes.length === 0) return null;
	return (
		<ItemGroup className="mt-2 gap-1">
			{notes.map(({ key, label, note, taskId }) => (
				<Item key={key} size="xs" variant="muted" role="listitem">
					<ItemContent>
						<ItemTitle className="text-xs text-muted-foreground">
							{label}
						</ItemTitle>
						<ItemDescription className="line-clamp-none text-foreground">
							{note}
						</ItemDescription>
					</ItemContent>
					{taskId ? (
						<ItemActions>
							<Button size="xs" variant="ghost" onClick={() => onShow(taskId)}>
								Show note
							</Button>
						</ItemActions>
					) : null}
				</Item>
			))}
		</ItemGroup>
	);
}

/** The note you kept that a note changes, under a Badge that says how. */
function KeptNote({ badge, text }: { badge: string; text: string }) {
	return (
		<Item size="xs" variant="muted" className="mb-2">
			<ItemContent>
				<ItemTitle>
					<Badge variant="outline">{badge}</Badge>
				</ItemTitle>
				<ItemDescription className="line-clamp-none text-foreground">
					{text}
				</ItemDescription>
			</ItemContent>
		</Item>
	);
}

/** One note of the learning: what it changes, its text, and where it applies. */
function NoteLine({
	note,
	ask,
	scope,
	chosen,
	scopeFlows,
}: {
	note: string;
	ask: NoteAsk;
	scope: NoteScope;
	/** The place the person chose for every note, or null. */
	chosen: NoteScope | null;
	scopeFlows: ScopeFlows;
}) {
	const { flows } = scopeFlows;
	const gone = chosen ? null : scopeGoneWords(scope, flows);
	const applies =
		ask.kind === "retires" || ask.kind === "gone" ? null : gone ? (
			<p className="mt-1 text-sm text-destructive">{gone}</p>
		) : (
			<p className="mt-1 text-sm text-muted-foreground">
				Applies to: {scopeWords(chosen ?? scope, flows)}
			</p>
		);
	return (
		<>
			{ask.kind === "replaces" ? (
				<KeptNote badge="Replaces this note you kept" text={ask.kept} />
			) : ask.kind === "retires" ? (
				<KeptNote badge="Retires this note you kept" text={ask.kept} />
			) : null}
			{ask.kind === "retires" ? (
				<span className="text-sm text-muted-foreground">Why: </span>
			) : null}
			{note}
			{ask.kind === "gone" ? (
				<p className="mt-1 text-sm text-muted-foreground">
					{ask.was === "replaces"
						? "This note was to replace a note you kept. That note is no longer there."
						: "This was a reason to retire a note you kept. That note is no longer there."}
				</p>
			) : null}
			{applies}
		</>
	);
}

/**
 * One step's learnings on the Review page: each note with what keeping it
 * does and where it applies, then Keep and Delete for all of them. Keep
 * names the change when one note replaces or retires a note you kept.
 */
export function LearningCard({
	task,
	review,
	keep,
	chosen,
	onChoose,
	scopeFlows,
	mayDecide,
	onKeep,
	onDelete,
	onMap,
	later,
}: {
	task: Extract<ReviewTask, { kind: "learning" }>;
	review: Review;
	keep: LearningKeep;
	/** The place the person chose for every note, or null: each note where it was proposed for. */
	chosen: NoteScope | null;
	onChoose: (scope: NoteScope | null) => void;
	scopeFlows: ScopeFlows;
	mayDecide: boolean;
	onKeep: () => void;
	onDelete: () => void;
	onMap: ReactNode;
	later: ReactNode;
}) {
	const { learning } = task;
	const { asks, words } = keep;
	const close = closeNotesShown(learning, review.queue);
	const notesWithClose = close.filter((near) => near.length > 0).length;
	const plain = words.keep === "Keep";
	return (
		<Card>
			<CardHeader>
				<CardDescription className="flex flex-wrap items-center gap-x-2">
					<LightbulbIcon aria-hidden="true" className="size-4" />
					{learning.stepId === null
						? "Night Shift learned this from a run ·"
						: "An agent learned this ·"}
					<Link
						to="/runs/$runId"
						params={{ runId: learning.runId }}
						className="underline underline-offset-2"
					>
						Open run
					</Link>
					· {formatRelative(learning.proposedAt)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				{learning.notes.length === 0 ? (
					<p className="text-muted-foreground">
						This text is not available now. Try again when the computer that
						keeps this Space is online.
					</p>
				) : (
					<ul className="flex list-disc flex-col gap-3 pl-5 text-lg leading-snug">
						{learning.notes.map((note, index) => (
							// The notes keep their order, and the same note may come twice.
							<li key={index}>
								<NoteLine
									note={note}
									ask={asks[index] ?? { kind: "new" }}
									scope={learning.scopes[index] ?? { kind: "project" }}
									chosen={chosen}
									scopeFlows={scopeFlows}
								/>
								<CloseNotes
									notes={close[index] ?? []}
									onShow={review.bringForward}
								/>
							</li>
						))}
					</ul>
				)}
				{notesWithClose > 0 ? (
					<Alert className="mt-4">
						<CopyIcon />
						<AlertTitle>{closeNotesTitle(notesWithClose)}</AlertTitle>
						<AlertDescription>
							They may repeat each other or disagree. Compare them, then keep or
							delete.
						</AlertDescription>
					</Alert>
				) : null}
				{mayDecide && keep.hasPlace && words.blocked === null ? (
					<div className="mt-4 flex flex-col gap-1.5 text-sm">
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-muted-foreground">Applies to</span>
							<ScopePicker
								value={chosen}
								onChange={onChoose}
								scopeFlows={scopeFlows}
								keepEmpty={keep.placeGone === null}
								emptyLabel={
									keep.placeGone === null
										? "As each note says"
										: "Choose where it applies"
								}
							/>
						</div>
						{keep.placeGone !== null && chosen === null ? (
							<p className="text-destructive">
								{keep.placeGone} Choose where the notes apply.
							</p>
						) : null}
					</div>
				) : null}
				{mayDecide && (words.blocked ?? words.summary) ? (
					<p className="mt-4 text-sm text-muted-foreground">
						{words.blocked ?? words.summary}
					</p>
				) : null}
			</CardContent>
			<CardFooter className="flex-wrap gap-2">
				{mayDecide ? (
					<>
						<Button disabled={!keep.mayKeep} onClick={onKeep}>
							{plain ? <CheckIcon data-icon="inline-start" /> : null}
							{words.keep}
							<Kbd>K</Kbd>
						</Button>
						<Button variant="outline" onClick={onDelete}>
							{plain ? <Trash2Icon data-icon="inline-start" /> : null}
							{words.other}
							<Kbd>D</Kbd>
						</Button>
					</>
				) : (
					<p className="text-sm text-muted-foreground">{ASK_A_MEMBER}</p>
				)}
				{onMap}
				{later}
			</CardFooter>
		</Card>
	);
}

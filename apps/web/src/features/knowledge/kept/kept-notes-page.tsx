import type { KeptNote } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { ArchiveIcon, NotebookTextIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { ErrorAlert } from "@/shared/failure";
import { PageSection } from "@/shared/page";
import { KnowledgeSection, useKnowledge } from "../layout";
import { type ScopeFlows, useScopeFlows } from "../scope";
import {
	doubtWords,
	effectLine,
	FLOW_CHANGED,
	givenLine,
	keptByLine,
	keptGroups,
	limitLine,
} from "./kept-words";
import { MoveNoteDialog } from "./move-note-dialog";
import { RetiredSheet } from "./retired-sheet";
import { type KeptNotes, useKeptNotes } from "./use-kept-notes";

/**
 * The notes agents get before each step, grouped by where they apply: the
 * whole project, a flow, or a step. A person retires a note or moves it,
 * and restores a retired note from the sheet. A Badge marks a note to look
 * at again, with one sentence that says why. Under a note, one line for
 * each flow that got it: how many runs finished since the note, and before.
 */
export function KnowledgeKeptNotesPage() {
	const { projectId, knowledge } = useKnowledge();
	const scopeFlows = useScopeFlows(projectId);
	const kept = useKeptNotes(projectId);
	const [moved, setMoved] = useState<KeptNote | null>(null);
	const [retiredOpen, setRetiredOpen] = useState(false);
	const notes = kept.notes ?? [];
	return (
		<KnowledgeSection
			title="Kept notes"
			description={limitLine(knowledge.notesPerStep)}
			actions={
				<Button variant="outline" onClick={() => setRetiredOpen(true)}>
					<ArchiveIcon data-icon="inline-start" />
					Retired notes
				</Button>
			}
		>
			{kept.error && !kept.notes ? (
				<ErrorAlert title="The kept notes did not load" error={kept.error} />
			) : kept.loading ? (
				<Skeleton className="h-40 w-full" />
			) : notes.length === 0 ? (
				<Empty className="border py-16">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<NotebookTextIcon aria-hidden="true" />
						</EmptyMedia>
						<EmptyTitle>No kept notes yet</EmptyTitle>
						<EmptyDescription>
							A note shows here when you keep a learning, or tell your agents a
							fact on the Knowledge page.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<div className="flex flex-col gap-8">
					{keptGroups(notes, scopeFlows.flows).map((group) => (
						<PageSection key={group.key} title={group.title}>
							<ItemGroup className="gap-2">
								{group.notes.map((note) => (
									<NoteRow
										key={`${note.file}:${note.id}`}
										note={note}
										scopeFlows={scopeFlows}
										kept={kept}
										onMove={() => setMoved(note)}
									/>
								))}
							</ItemGroup>
						</PageSection>
					))}
				</div>
			)}
			<MoveNoteDialog
				note={moved}
				scopeFlows={scopeFlows}
				moving={kept.moving}
				onMove={kept.move}
				onClose={() => setMoved(null)}
			/>
			<RetiredSheet
				projectId={projectId}
				open={retiredOpen}
				onClose={() => setRetiredOpen(false)}
				scopeFlows={scopeFlows}
				kept={kept}
			/>
		</KnowledgeSection>
	);
}

function NoteRow({
	note,
	scopeFlows,
	kept,
	onMove,
}: {
	note: KeptNote;
	scopeFlows: ScopeFlows;
	kept: KeptNotes;
	onMove: () => void;
}) {
	const doubt = doubtWords(note, scopeFlows.flows);
	const facts = [keptByLine(note), givenLine(note)].filter(Boolean).join(" · ");
	const retiring =
		kept.retiring?.file === note.file && kept.retiring.id === note.id;
	return (
		<Item variant="outline" role="listitem">
			<ItemContent>
				<ItemTitle className="line-clamp-none font-normal whitespace-pre-wrap">
					{note.text}
				</ItemTitle>
				{facts ? (
					<ItemDescription className="line-clamp-none tabular-nums">
						{facts}
					</ItemDescription>
				) : null}
				{note.effects.map((effect) => (
					<div
						key={effect.flow}
						className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums"
					>
						<span>{effectLine(effect)}</span>
						{effect.flowChanged ? (
							<Tooltip>
								<TooltipTrigger
									render={<Badge variant="outline">{FLOW_CHANGED.badge}</Badge>}
								/>
								<TooltipContent>{FLOW_CHANGED.reason}</TooltipContent>
							</Tooltip>
						) : null}
					</div>
				))}
				{doubt ? (
					<div className="flex flex-wrap items-center gap-2 text-sm">
						<Badge variant="secondary">
							<TriangleAlertIcon aria-hidden="true" />
							{doubt.badge}
						</Badge>
						<span className="text-muted-foreground">{doubt.reason}</span>
					</div>
				) : null}
			</ItemContent>
			{note.mayDecide ? (
				<ItemActions>
					<Button size="sm" variant="ghost" onClick={onMove}>
						Move note
					</Button>
					<Button
						size="sm"
						variant="outline"
						disabled={retiring}
						onClick={() => kept.retire(note)}
					>
						Retire note
					</Button>
				</ItemActions>
			) : null}
		</Item>
	);
}

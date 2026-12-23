import type { KeptNote, NoteScope } from "@nightshift/client";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { ItemGroup } from "@nightshift/ui/components/item";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@nightshift/ui/components/tabs";
import { useQuery } from "@tanstack/react-query";
import {
	ArchiveIcon,
	FlaskConicalIcon,
	type LucideIcon,
	NotebookTextIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { ErrorAlert } from "@/shared/failure";
import { PageSection } from "@/shared/page";
import { KnowledgeSection, useKnowledge } from "../layout";
import { knowledgeQueries } from "../queries";
import { type ScopeFlows, useScopeFlows } from "../scope";
import { MoveNoteDialog } from "./move-note-dialog";
import { KeptRow, RetiredRow, TrialRow } from "./note-rows";
import { limitLine, noteGroups } from "./note-words";
import { type NoteActions, useNoteActions } from "./use-note-actions";

export function KnowledgeNotesPage() {
	const { projectId, knowledge } = useKnowledge();
	const scopeFlows = useScopeFlows(projectId);
	const actions = useNoteActions(projectId);
	return (
		<KnowledgeSection
			title="Notes"
			description={limitLine(knowledge.notesPerStep)}
		>
			<Tabs defaultValue="kept" className="gap-6">
				<TabsList>
					<TabsTrigger value="kept">Kept</TabsTrigger>
					<TabsTrigger value="trial">On trial</TabsTrigger>
					<TabsTrigger value="retired">Retired</TabsTrigger>
				</TabsList>
				<TabsContent value="kept">
					<KeptNotes
						projectId={projectId}
						scopeFlows={scopeFlows}
						actions={actions}
						mode={knowledge.learningMode}
					/>
				</TabsContent>
				<TabsContent value="trial">
					<TrialNotes
						projectId={projectId}
						scopeFlows={scopeFlows}
						actions={actions}
					/>
				</TabsContent>
				<TabsContent value="retired">
					<RetiredNotes
						projectId={projectId}
						scopeFlows={scopeFlows}
						actions={actions}
					/>
				</TabsContent>
			</Tabs>
		</KnowledgeSection>
	);
}

function NoteList<T extends { scope: NoteScope; file: string; id: string }>({
	notes,
	error,
	failed,
	empty,
	scopeFlows,
	row,
}: {
	notes: readonly T[] | undefined;
	error: Error | null;
	failed: string;
	empty: { icon: LucideIcon; title: string; description: string };
	scopeFlows: ScopeFlows;
	row: (note: T) => ReactNode;
}) {
	if (!notes) {
		return error ? (
			<ErrorAlert title={failed} error={error} />
		) : (
			<Skeleton className="h-40 w-full" />
		);
	}
	if (notes.length === 0) {
		const Icon = empty.icon;
		return (
			<Empty className="border py-16">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<Icon aria-hidden="true" />
					</EmptyMedia>
					<EmptyTitle>{empty.title}</EmptyTitle>
					<EmptyDescription>{empty.description}</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}
	return (
		<div className="flex flex-col gap-8">
			{noteGroups(notes, scopeFlows.flows).map((group) => (
				<PageSection key={group.key} title={group.title}>
					<ItemGroup className="gap-2">{group.notes.map(row)}</ItemGroup>
				</PageSection>
			))}
		</div>
	);
}

type ListProps = {
	projectId: string;
	scopeFlows: ScopeFlows;
	actions: NoteActions;
};

function KeptNotes({
	projectId,
	scopeFlows,
	actions,
	mode,
}: ListProps & { mode: "off" | "ask" | "auto" }) {
	const kept = useQuery(knowledgeQueries.kept(projectId));
	const [moved, setMoved] = useState<KeptNote | null>(null);
	return (
		<>
			<NoteList
				notes={kept.data}
				error={kept.error}
				failed="The kept notes did not load"
				empty={{
					icon: NotebookTextIcon,
					title: "No kept notes yet",
					description:
						"A note shows here when its trial ends well, or when you tell your agents a fact on the Knowledge page.",
				}}
				scopeFlows={scopeFlows}
				row={(note) => (
					<KeptRow
						key={`${note.file}:${note.id}`}
						note={note}
						flows={scopeFlows.flows}
						mode={mode}
						retiring={actions.retiring(note)}
						onRetire={actions.retire}
						onMove={setMoved}
					/>
				)}
			/>
			<MoveNoteDialog
				note={moved}
				scopeFlows={scopeFlows}
				moving={actions.moving}
				onMove={actions.move}
				onClose={() => setMoved(null)}
			/>
		</>
	);
}

function TrialNotes({ projectId, scopeFlows, actions }: ListProps) {
	const trial = useQuery(knowledgeQueries.trial(projectId));
	return (
		<NoteList
			notes={trial.data}
			error={trial.error}
			failed="The notes on trial did not load"
			empty={{
				icon: FlaskConicalIcon,
				title: "No notes on trial",
				description:
					"When Night Shift learns a note from a run, it tries the note in the next runs. The note shows here in that time.",
			}}
			scopeFlows={scopeFlows}
			row={(note) => (
				<TrialRow
					key={`${note.file}:${note.id}`}
					note={note}
					actions={actions}
				/>
			)}
		/>
	);
}

function RetiredNotes({ projectId, scopeFlows, actions }: ListProps) {
	const retired = useQuery(knowledgeQueries.retired(projectId));
	return (
		<NoteList
			notes={retired.data}
			error={retired.error}
			failed="The retired notes did not load"
			empty={{
				icon: ArchiveIcon,
				title: "No retired notes",
				description:
					"Agents do not get a retired note. It stays here, and you can restore it.",
			}}
			scopeFlows={scopeFlows}
			row={(note) => (
				<RetiredRow
					key={`${note.file}:${note.id}`}
					note={note}
					actions={actions}
				/>
			)}
		/>
	);
}

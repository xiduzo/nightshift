import {
	type KeptNote,
	type NoteScope,
	scopeKey,
	scopeKnown,
} from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import { Spinner } from "@nightshift/ui/components/spinner";
import { useState } from "react";
import { type ScopeFlows, ScopePicker } from "../scope";

export function MoveNoteDialog({
	note,
	scopeFlows,
	moving,
	onMove,
	onClose,
}: {
	note: KeptNote | null;
	scopeFlows: ScopeFlows;
	moving: boolean;
	onMove: (note: KeptNote, scope: NoteScope) => Promise<unknown>;
	onClose: () => void;
}) {
	return (
		<Dialog open={note !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md">
				{note ? (
					<MoveNoteForm
						note={note}
						scopeFlows={scopeFlows}
						moving={moving}
						onMove={onMove}
						onClose={onClose}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

function MoveNoteForm({
	note,
	scopeFlows,
	moving,
	onMove,
	onClose,
}: {
	note: KeptNote;
	scopeFlows: ScopeFlows;
	moving: boolean;
	onMove: (note: KeptNote, scope: NoteScope) => Promise<unknown>;
	onClose: () => void;
}) {
	const [scope, setScope] = useState<NoteScope | null>(
		scopeKnown(note.scope, scopeFlows.flows) ? note.scope : null,
	);
	const same = scope !== null && scopeKey(scope) === scopeKey(note.scope);
	return (
		<>
			<DialogHeader>
				<DialogTitle>Move note</DialogTitle>
				<DialogDescription className="line-clamp-4 whitespace-pre-wrap">
					{note.text}
				</DialogDescription>
			</DialogHeader>
			<div className="flex flex-wrap items-center gap-2 text-sm">
				<span className="text-muted-foreground">Applies to</span>
				<ScopePicker
					value={scope}
					onChange={setScope}
					scopeFlows={scopeFlows}
					emptyLabel="Choose where it applies"
					disabled={moving}
				/>
			</div>
			<DialogFooter>
				<DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
				<Button
					disabled={scope === null || same || moving}
					onClick={() => {
						if (scope === null) return;
						void onMove(note, scope).then(onClose, () => {});
					}}
				>
					{moving ? <Spinner data-icon="inline-start" /> : null}
					Move note
				</Button>
			</DialogFooter>
		</>
	);
}

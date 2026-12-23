import type { KeptNote, RetiredNote } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemTitle,
} from "@nightshift/ui/components/item";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import { memo, type ReactNode } from "react";
import type { ScopeFlows } from "../scope";
import {
	doubtLine,
	effectLine,
	FLOW_CHANGED,
	givenLine,
	keptByLine,
	keptChangeLine,
	progressLine,
	recordLine,
	retiredLine,
	type TrialNote,
} from "./note-words";
import type { NoteActions } from "./use-note-actions";

function NoteRow({
	text,
	lines,
	children,
	actions,
}: {
	text: string;
	lines: readonly (string | null)[];
	children?: ReactNode;
	actions: ReactNode;
}) {
	return (
		<Item variant="outline" role="listitem">
			<ItemContent>
				<ItemTitle className="line-clamp-none font-normal whitespace-pre-wrap">
					{text}
				</ItemTitle>
				{lines
					.filter((line): line is string => Boolean(line))
					.map((line) => (
						<ItemDescription
							key={line}
							className="line-clamp-none tabular-nums"
						>
							{line}
						</ItemDescription>
					))}
				{children}
			</ItemContent>
			{actions ? <ItemActions>{actions}</ItemActions> : null}
		</Item>
	);
}

export const KeptRow = memo(function KeptRow({
	note,
	flows,
	mode,
	retiring,
	onRetire,
	onMove,
}: {
	note: KeptNote;
	flows: ScopeFlows["flows"];
	mode: "off" | "ask" | "auto";
	retiring: boolean;
	onRetire: (note: KeptNote) => void;
	onMove: (note: KeptNote) => void;
}) {
	const doubt = doubtLine(note, flows, mode);
	const facts = [
		keptByLine(note),
		givenLine({ given: note.given, doubt: doubt ? note.doubt : null }),
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<NoteRow
			text={note.text}
			lines={[facts, recordLine(note), keptChangeLine(note.lastChange), doubt]}
			actions={
				note.mayDecide ? (
					<>
						<Button size="sm" variant="ghost" onClick={() => onMove(note)}>
							Move note
						</Button>
						<Button
							size="sm"
							variant="outline"
							disabled={retiring}
							onClick={() => onRetire(note)}
						>
							Retire note
						</Button>
					</>
				) : null
			}
		>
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
		</NoteRow>
	);
});

export function TrialRow({
	note,
	actions,
}: {
	note: TrialNote;
	actions: NoteActions;
}) {
	const busy = actions.keeping(note) || actions.retiring(note);
	return (
		<NoteRow
			text={note.text}
			lines={[
				[note.day && `On trial since ${note.day}`, progressLine(note.progress)]
					.filter(Boolean)
					.join(" · "),
				recordLine(note),
				note.replaces?.text
					? `Tried in place of: “${note.replaces.text}”`
					: null,
			]}
			actions={
				note.mayDecide ? (
					<>
						<Button
							size="sm"
							variant="ghost"
							disabled={busy}
							onClick={() => actions.keep(note)}
						>
							Keep note
						</Button>
						<Button
							size="sm"
							variant="outline"
							disabled={busy}
							onClick={() => actions.retire(note)}
						>
							Retire note
						</Button>
					</>
				) : null
			}
		/>
	);
}

export function RetiredRow({
	note,
	actions,
}: {
	note: RetiredNote;
	actions: NoteActions;
}) {
	return (
		<NoteRow
			text={note.text}
			lines={[keptByLine(note), retiredLine(note)]}
			actions={
				note.mayDecide ? (
					<Button
						size="sm"
						variant="outline"
						disabled={actions.restoring(note)}
						onClick={() => actions.restore(note)}
					>
						Restore note
					</Button>
				) : null
			}
		/>
	);
}

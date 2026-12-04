import { groupToolCalls, subagentTask } from "@nightshift/client";
import type {
	CommandItem,
	ExitItem,
	LogItem,
	ThinkingItem,
	ToolItem,
	TranscriptItem,
} from "./transcript-items";

export type TranscriptRow =
	| { kind: "item"; item: TranscriptItem }
	| { kind: "tool-calls"; items: (ToolItem | ThinkingItem)[] }
	| { kind: "command"; command: CommandItem; log?: LogItem; exit?: ExitItem };

export function rowKey(row: TranscriptRow): string {
	return row.kind === "item"
		? row.item.key
		: row.kind === "command"
			? row.command.key
			: (row.items[0]?.key ?? "tool-calls");
}

function sameRow(kept: TranscriptRow, row: TranscriptRow): boolean {
	if (kept.kind === "item" && row.kind === "item")
		return kept.item === row.item;
	if (kept.kind === "command" && row.kind === "command") {
		return (
			kept.command === row.command &&
			kept.log === row.log &&
			kept.exit === row.exit
		);
	}
	if (kept.kind === "tool-calls" && row.kind === "tool-calls") {
		return (
			kept.items.length === row.items.length &&
			kept.items.every((item, at) => item === row.items[at])
		);
	}
	return false;
}

export function changedRows(
	items: readonly TranscriptItem[],
	index: ReadonlyMap<string, number>,
	kept: readonly TranscriptRow[],
	from: number,
): readonly TranscriptRow[] {
	if (from >= items.length) return kept;
	const startOf = (row: TranscriptRow | undefined) =>
		row ? (index.get(rowKey(row)) ?? 0) : 0;
	let at = kept.length;
	while (at > 0 && startOf(kept[at - 1]) >= from) at--;
	at = Math.max(at - 1, 0);
	while (at > 0 && joinsRun(kept[at - 1])) at--;
	const old = kept.slice(at);
	const byKey = new Map(old.map((row) => [rowKey(row), row]));
	let same = true;
	const tail = freshRows(items.slice(startOf(kept[at]))).map((row, place) => {
		const was = byKey.get(rowKey(row));
		const next = was && sameRow(was, row) ? was : row;
		if (next !== old[place]) same = false;
		return next;
	});
	return same && tail.length === old.length
		? kept
		: [...kept.slice(0, at), ...tail];
}

function joinsRun(row: TranscriptRow | undefined): boolean {
	return row !== undefined && joinsGroup(row);
}

function freshRows(items: readonly TranscriptItem[]): TranscriptRow[] {
	const rows: TranscriptRow[] = [];
	for (let at = 0; at < items.length; at++) {
		const item = items[at];
		if (!item) continue;
		if (item.kind !== "command") {
			rows.push({ kind: "item", item });
			continue;
		}
		const row: Extract<TranscriptRow, { kind: "command" }> = {
			kind: "command",
			command: item,
		};
		const next = items[at + 1];
		if (next?.kind === "log") {
			row.log = next;
			at++;
		}
		const after = items[at + 1];
		if (after?.kind === "exit") {
			row.exit = after;
			at++;
		}
		rows.push(row);
	}
	return groupToolCalls(rows, (row) => joinsGroup(row)).flatMap(
		(grouped): TranscriptRow[] => {
			if (grouped.kind === "item") return [grouped.item];
			const items = grouped.items.flatMap((row) =>
				row.kind === "item" &&
				(row.item.kind === "tool" || row.item.kind === "thinking")
					? [row.item]
					: [],
			);
			const calls = items.filter((item) => item.kind === "tool").length;
			return calls < 2 ? grouped.items : [{ kind: "tool-calls", items }];
		},
	);
}

function joinsGroup(row: TranscriptRow): boolean {
	if (row.kind !== "item") return false;
	const { item } = row;
	if (item.kind === "thinking") return true;
	return (
		item.kind === "tool" &&
		!(item.hasInput && subagentTask(item.name, item.input))
	);
}

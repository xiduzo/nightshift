import type * as React from "react";
import type { GrammarState } from "shiki/core";

import { sameGrammarState } from "./grammar-state";

export type RowHighlighter = {
	epoch(): number;
	split(code: string): string[];
	join(rows: readonly string[]): string;
	highlight(
		code: string,
		state?: GrammarState,
	): { lines: React.ReactNode[]; state: GrammarState | undefined };
};

type Row = {
	text: string;
	line: React.ReactNode;
	after: { state: GrammarState | undefined } | null;
};

export type HighlightedRows = readonly Row[];

function sharedStart(kept: HighlightedRows, texts: readonly string[]) {
	const most = Math.min(kept.length, texts.length);
	let at = 0;

	while (at < most && kept[at]?.text === texts[at]) {
		at++;
	}

	return at;
}

function sharedEnd(
	kept: HighlightedRows,
	texts: readonly string[],
	start: number,
) {
	const most = Math.min(kept.length, texts.length) - start;
	let count = 0;

	while (
		count < most &&
		kept[kept.length - 1 - count]?.text === texts[texts.length - 1 - count]
	) {
		count++;
	}

	return count;
}

function knownBefore(kept: HighlightedRows, start: number) {
	let at = start;

	while (at > 0 && !kept[at - 1]?.after) {
		at--;
	}

	return at;
}

export function stateAfter(rows: HighlightedRows) {
	return rows.at(-1)?.after?.state;
}

export function highlightRows(
	kept: HighlightedRows,
	texts: readonly string[],
	highlighter: RowHighlighter,
): HighlightedRows {
	const start = sharedStart(kept, texts);

	if (start === texts.length && start === kept.length) {
		return kept;
	}

	const end = sharedEnd(kept, texts, start);
	const from = knownBefore(kept, start);
	const rows = kept.slice(0, from);
	let state = stateAfter(rows);

	if (end === 0) {
		if (from === texts.length) {
			return rows;
		}

		const result = highlighter.highlight(
			highlighter.join(texts.slice(from)),
			state,
		);

		for (let at = from; at < texts.length; at++) {
			rows.push({
				text: texts[at] as string,
				line: at < start ? kept[at]?.line : result.lines[at - from],
				after: at === texts.length - 1 ? { state: result.state } : null,
			});
		}

		return rows;
	}

	const shift = kept.length - texts.length;

	for (let at = from; at < texts.length; at++) {
		if (at >= texts.length - end) {
			const before = kept[at + shift - 1]?.after;

			if (before && sameGrammarState(before.state, state)) {
				for (let rest = at + shift; rest < kept.length; rest++) {
					rows.push(kept[rest] as Row);
				}

				return rows;
			}
		}

		const text = texts[at] as string;
		const result = highlighter.highlight(text, state);

		state = result.state;
		rows.push({
			text,
			line: at < start ? kept[at]?.line : result.lines[0],
			after: { state },
		});
	}

	return rows;
}

export type Highlighted<T extends RowHighlighter | null> = {
	highlighter: T;
	epoch: number;
	text: string | null;
	rows: HighlightedRows;
};

const NO_ROWS: HighlightedRows = [];

export const NOT_HIGHLIGHTED: Highlighted<null> = {
	highlighter: null,
	epoch: 0,
	text: null,
	rows: NO_ROWS,
};

export function highlightText<T extends RowHighlighter | null>(
	done: Highlighted<T | null>,
	highlighter: T,
	text: string | null,
): Highlighted<T | null> {
	const epoch = highlighter?.epoch() ?? 0;
	const kept =
		done.highlighter === highlighter && done.epoch === epoch
			? done
			: { highlighter, epoch, text: null, rows: NO_ROWS };

	if (!highlighter || kept.text === text) {
		return kept;
	}

	return {
		highlighter,
		epoch,
		text,
		rows: highlightRows(
			kept.rows,
			text === null ? [] : highlighter.split(text),
			highlighter,
		),
	};
}

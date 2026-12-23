import * as React from "react";

import {
	type HighlightedRows,
	highlightRows,
	stateAfter,
} from "./highlighted-rows";
import { loadHighlighter } from "./highlighter";

const NO_ROWS: HighlightedRows = [];

export function useHighlightedCode(value: string, language: string) {
	const code = value.endsWith("\n") ? value.slice(0, -1) : value;
	const [loaded, setLoaded] = React.useState<{
		language: string;
		highlighter: Awaited<ReturnType<typeof loadHighlighter>>;
	} | null>(null);
	const highlighter = loaded?.language === language ? loaded.highlighter : null;

	React.useEffect(() => {
		let cancelled = false;

		loadHighlighter(language)
			.then((next) => {
				if (!cancelled) {
					setLoaded({ language, highlighter: next });
				}
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [language]);

	const [done, setDone] = React.useState<{
		highlighter: typeof highlighter;
		text: string | null;
		rows: HighlightedRows;
	}>({ highlighter: null, text: null, rows: NO_ROWS });

	const end = code.lastIndexOf("\n") + 1;
	const text = end > 0 ? code.slice(0, end - 1) : null;
	let next = done;

	if (next.highlighter !== highlighter) {
		next = { highlighter, text: null, rows: NO_ROWS };
	}

	if (highlighter && next.text !== text) {
		next = {
			highlighter,
			text,
			rows: highlightRows(
				next.rows,
				text === null ? [] : highlighter.split(text),
				highlighter,
			),
		};
	}

	if (next !== done) {
		setDone(next);
	}

	const tail = code.slice(end);

	return React.useMemo(() => {
		if (!highlighter) {
			return code.split("\n");
		}

		return [
			...next.rows.map((row) => row.line),
			highlighter.highlight(tail, stateAfter(next.rows)).lines[0],
		];
	}, [code, highlighter, next, tail]);
}

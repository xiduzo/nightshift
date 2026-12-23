import * as React from "react";

import {
	type Highlighted,
	highlightText,
	NOT_HIGHLIGHTED,
	stateAfter,
} from "./highlighted-rows";
import { loadHighlighter } from "./highlighter";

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

	const [done, setDone] =
		React.useState<Highlighted<typeof highlighter>>(NOT_HIGHLIGHTED);

	const end = code.lastIndexOf("\n") + 1;
	const next = highlightText(
		done,
		highlighter,
		end > 0 ? code.slice(0, end - 1) : null,
	);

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

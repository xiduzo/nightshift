import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { knowledgeQueries } from "../queries";

const TYPING_PAUSE = 250;

export function useKnowledgeHits(
	projectId: string,
	options: { enabled?: boolean } = {},
) {
	const { enabled = true } = options;
	const [text, setText] = useState("");
	const [query, setQuery] = useState("");

	useEffect(() => {
		const timer = setTimeout(() => setQuery(text.trim()), TYPING_PAUSE);
		return () => clearTimeout(timer);
	}, [text]);

	const hits = useQuery({
		...knowledgeQueries.search(projectId, query),
		enabled: enabled && query !== "",
		placeholderData: keepPreviousData,
	});

	return {
		text,
		setText,
		query,
		hits,
		clear: () => {
			setText("");
			setQuery("");
		},
	};
}

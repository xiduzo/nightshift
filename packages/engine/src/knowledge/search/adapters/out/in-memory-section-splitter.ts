import { isMarkdown } from "../../../../contract";
import type { SectionSplitter } from "../../application/ports";
import {
	emptySection,
	headingsByLine,
	pagesOf,
	placedSection,
} from "../../domain/sections";

export function inMemorySectionSplitter() {
	const twin = {
		paths: [] as string[],
		async split(...[path, content]: Parameters<SectionSplitter["split"]>) {
			twin.paths.push(path);
			const pages = pagesOf(content);
			if (pages.length === 0) return [emptySection(path)];
			return pages.map(({ text, page }) =>
				placedSection(
					path,
					text.trim(),
					{ line: 1, page },
					isMarkdown(path) ? headingsByLine(text) : [],
				),
			);
		},
	};
	return twin satisfies SectionSplitter;
}

export type InMemorySectionSplitter = ReturnType<
	typeof inMemorySectionSplitter
>;

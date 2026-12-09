const MARKDOWN = new Set([".md", ".markdown", ".mdx"]);

function extensionOf(path: string): string {
	const name = path.split("/").at(-1) ?? path;
	const dot = name.lastIndexOf(".");
	return dot <= 0 || name === ".." ? "" : name.slice(dot);
}

export const isMarkdown = (path: string) =>
	MARKDOWN.has(extensionOf(path).toLowerCase());

export type MarkdownHeading = {
	level: number;
	text: string;
	line: number;
};

export function markdownHeadings(text: string): MarkdownHeading[] {
	const out: MarkdownHeading[] = [];
	const lines = text.split("\n");
	const frontMatterEnd =
		lines[0]?.trimEnd() === "---"
			? lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---")
			: -1;
	let fence: string | null = null;
	for (const [i, raw] of lines.entries()) {
		if (i <= frontMatterEnd) continue;
		const line = raw.trimEnd();
		const opens = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
		if (fence) {
			if (opens?.[1]?.startsWith(fence)) fence = null;
		} else if (opens?.[1]) {
			fence = opens[1].slice(0, 3);
		} else {
			const heading = /^\s{0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
			if (heading?.[1] && heading[2]) {
				out.push({
					level: heading[1].length,
					text: heading[2].trim(),
					line: i + 1,
				});
			}
		}
	}
	return out;
}

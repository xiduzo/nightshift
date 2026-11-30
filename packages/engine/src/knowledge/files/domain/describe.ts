export type DocumentPage = {
	pageContent: string;
	metadata: { title?: string; loc?: { pageNumber: number } };
};

export type DescribedSource =
	| { docs: readonly DocumentPage[] | null }
	| { text: string };

export type Description = { title: string; sentence: string };

export const HEAD_BYTES = 4096;
const TEXT_FILES = new Set([".md", ".markdown", ".mdx", ".txt", ".rst"]);

function extensionOf(path: string): string {
	const name = path.split("/").at(-1) ?? path;
	const dot = name.lastIndexOf(".");
	return dot <= 0 || name === ".." ? "" : name.slice(dot);
}

export const isText = (path: string) =>
	TEXT_FILES.has(extensionOf(path).toLowerCase());

function fallbackTitle(path: string): string {
	const name = path.split("/").at(-1) ?? path;
	return name.slice(0, name.length - extensionOf(name).length) || name;
}

export function pagesText(docs: readonly DocumentPage[]): string {
	return docs
		.map((doc) => doc.pageContent)
		.join("\n\n")
		.replace(/\r\n?/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

export function describeFile(
	path: string,
	content: DescribedSource,
): Description {
	const name = path.split("/").at(-1) ?? path;
	const nameOnly = { title: name, sentence: "" };
	if ("docs" in content) {
		return content.docs === null
			? nameOnly
			: describeDocument(content.docs, fallbackTitle(path));
	}
	return isText(path)
		? describeText(content.text.slice(0, HEAD_BYTES), fallbackTitle(path))
		: nameOnly;
}

function describeDocumentText(text: string, fallback: string): Description {
	const lines = text
		.split("\n")
		.map(oneLine)
		.filter((line) => line !== "");
	const first = lines[0] ?? "";
	const isTitle =
		first.length > 0 && first.length <= 100 && !/[.!?:;,]$/.test(first);
	const rest = isTitle ? lines.slice(1) : lines;
	return {
		title: isTitle ? first : fallback,
		sentence: rest.length > 0 ? firstSentence(rest.join(" ")) : "",
	};
}

function describeDocument(
	docs: readonly DocumentPage[],
	fallback: string,
): Description {
	const fromText = describeDocumentText(
		pagesText(docs).slice(0, HEAD_BYTES),
		fallback,
	);
	const title = docs[0]?.metadata.title;
	return title ? { ...fromText, title } : fromText;
}

function describeText(
	text: string,
	fallback: string,
): { title: string; sentence: string } {
	let title = "";
	let sentence = "";
	let inFrontMatter = false;
	let inFence = false;
	const lines = text.split(/\r?\n/);
	for (const [i, raw] of lines.entries()) {
		const line = raw.trim();
		if (i === 0 && line === "---") {
			inFrontMatter = true;
			continue;
		}
		if (inFrontMatter) {
			if (line === "---") inFrontMatter = false;
			else if (!title) {
				const match = /^title:\s*["']?(.+?)["']?\s*$/.exec(line);
				if (match?.[1]) title = match[1];
			}
			continue;
		}
		if (line.startsWith("```") || line.startsWith("~~~")) {
			inFence = !inFence;
			continue;
		}
		if (inFence || line === "") continue;
		const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
		if (heading?.[1]) {
			if (!title) title = heading[1];
			continue;
		}
		if (/^(<|!\[|\||>|[-*_]{3,}$)/.test(line)) continue;
		if (!sentence) {
			sentence = firstSentence(line);
			if (title) break;
		}
	}
	return { title: oneLine(title) || fallback, sentence };
}

function firstSentence(line: string): string {
	const plain = oneLine(line.replace(/^[-*+]\s+|^\d+\.\s+/, ""));
	const end = /[.!?](\s|$)/.exec(plain);
	const sentence = end ? plain.slice(0, end.index) : plain;
	return sentence.length > 200 ? `${sentence.slice(0, 199)}…` : sentence;
}

export function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").replace(/`/g, "'").trim();
}

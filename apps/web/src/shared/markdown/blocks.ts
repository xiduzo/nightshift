const WHOLE = [
	/^ {0,3}\[[^\]]+\]:/m,
	/\[\^/,
	/^ {0,3}<(?:script|pre|style|textarea|!|\?)/im,
];
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const JOINS_BEFORE = /^(?:\s|[-+*](?:\s|$)|\d{1,9}[.)](?:\s|$))/;

function fenceOf(line: string): string | undefined {
	const match = FENCE.exec(line);
	if (!match) return undefined;
	const [, marks = "", info = ""] = match;
	return marks.startsWith("`") && info.includes("`") ? undefined : marks;
}

function closes(line: string, open: string): boolean {
	const marks = fenceOf(line);
	return (
		marks !== undefined &&
		marks[0] === open[0] &&
		marks.length >= open.length &&
		line.trim() === marks
	);
}

const BLOCK_CHARS = 1000;

export function markdownBlocks(text: string, least = BLOCK_CHARS): string[] {
	if (WHOLE.some((pattern) => pattern.test(text))) return [text];
	const lines = text.split("\n");
	const blocks: string[] = [];
	let start = 0;
	let fence: string | undefined;
	let blank = false;
	let filled = false;
	let chars = 0;
	for (let at = 0; at < lines.length; at++) {
		const line = lines[at] as string;
		chars += line.length + 1;
		if (fence !== undefined) {
			if (closes(line, fence)) fence = undefined;
			continue;
		}
		if (line.trim() === "") {
			blank = true;
			continue;
		}
		if (
			blank &&
			filled &&
			!JOINS_BEFORE.test(line) &&
			chars - line.length - 1 >= least
		) {
			blocks.push(`${lines.slice(start, at).join("\n")}\n`);
			start = at;
			chars = line.length + 1;
		}
		blank = false;
		filled = true;
		fence = fenceOf(line);
	}
	blocks.push(lines.slice(start).join("\n"));
	return blocks;
}

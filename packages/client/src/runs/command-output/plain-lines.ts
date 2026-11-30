const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);

const ESCAPES = new RegExp(
	`${ESC}\\[[0-?]*[ -/]*[@-~]|${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)|${ESC}[@-Z\\\\-_]`,
	"g",
);

export function stripAnsi(text: string): string {
	return text.includes(ESC) ? text.replace(ESCAPES, "") : text;
}

export type ScanSize = { head: number; tail: number };

export function headAndTail(text: string, { head, tail }: ScanSize): string {
	if (text.length <= head + tail) return text;
	const headEnd = text.lastIndexOf("\n", head);
	const tailStart = text.indexOf("\n", text.length - tail);
	const first = text.slice(0, headEnd < 0 ? head : headEnd);
	const last = tailStart < 0 ? "" : text.slice(tailStart + 1);
	return `${first}\n${last}`;
}

export function plainLines(text: string, size: ScanSize): string[] {
	const lines = stripAnsi(headAndTail(text, size)).split("\n");
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] as string;
		if (!line.includes("\r")) continue;
		const trimmed = line.endsWith("\r") ? line.slice(0, -1) : line;
		const at = trimmed.lastIndexOf("\r");
		lines[i] = at < 0 ? trimmed : trimmed.slice(at + 1);
	}
	return withoutTaskPrefix(lines);
}

const TASK_PREFIX = /^@?[\w.-]+(?:\/[\w.-]+)?:[\w.-]+(?::[\w.-]+)*: ?/;

function withoutTaskPrefix(lines: string[]): string[] {
	let filled = 0;
	let prefixed = 0;
	for (const line of lines.slice(0, 400)) {
		if (!line.trim()) continue;
		filled++;
		if (TASK_PREFIX.test(line)) prefixed++;
	}
	if (filled < 3 || prefixed / filled < 0.6) return lines;
	return lines.map((line) => line.replace(TASK_PREFIX, ""));
}

const DURATION =
	/^\s*(?:(\d+)\s*h\s*)?(?:(\d+)\s*m(?!s)\s*)?(?:(\d+(?:\.\d+)?)\s*(ms|s|secs?|seconds?)?)?\s*$/i;

export function durationMs(text: string): number | undefined {
	const match = DURATION.exec(text);
	if (!match) return undefined;
	const [, hours, minutes, amount, unit] = match;
	if (hours === undefined && minutes === undefined && amount === undefined)
		return undefined;
	let ms = 0;
	if (hours) ms += Number(hours) * 3_600_000;
	if (minutes) ms += Number(minutes) * 60_000;
	if (amount !== undefined) {
		if (!unit && !hours && !minutes) return undefined;
		ms += Number(amount) * (unit?.toLowerCase() === "ms" ? 1 : 1000);
	}
	return Math.round(ms * 1000) / 1000;
}

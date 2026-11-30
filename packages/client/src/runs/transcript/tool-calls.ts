export type ToolKind = "command" | "read" | "edit" | "search" | "web" | "other";

export function toolKind(name: string): ToolKind {
	const lower = name.toLowerCase();
	if (lower.includes("todo")) return "other";
	if (lower.includes("web") || lower.includes("fetch") || lower === "url")
		return "web";
	if (
		lower === "bash" ||
		lower.includes("shell") ||
		lower.includes("exec") ||
		lower.includes("command") ||
		lower.includes("terminal")
	)
		return "command";
	if (
		lower.includes("edit") ||
		lower.includes("write") ||
		lower.includes("patch") ||
		lower.includes("str_replace") ||
		lower === "create_file"
	)
		return "edit";
	if (
		lower === "read" ||
		lower === "read_file" ||
		lower === "view" ||
		lower === "cat"
	)
		return "read";
	if (
		lower.includes("grep") ||
		lower.includes("glob") ||
		lower === "search" ||
		lower === "codebase_search" ||
		lower === "find" ||
		lower === "ls" ||
		lower === "list" ||
		lower === "list_dir"
	)
		return "search";
	return "other";
}

const KIND_WORDS: readonly [ToolKind, (count: number) => string][] = [
	["command", (n) => `ran ${n} ${n === 1 ? "command" : "commands"}`],
	["read", (n) => `read ${n} ${n === 1 ? "file" : "files"}`],
	["edit", (n) => `edited ${n} ${n === 1 ? "file" : "files"}`],
	["search", (n) => (n === 1 ? "searched once" : `searched ${n} times`)],
	["web", (n) => `opened ${n} web ${n === 1 ? "page" : "pages"}`],
	["other", (n) => `used ${n} ${n === 1 ? "tool" : "tools"}`],
];

export function toolCallsSummary(names: readonly string[]): string {
	const counts = new Map<ToolKind, number>();
	for (const name of names) {
		const kind = toolKind(name);
		counts.set(kind, (counts.get(kind) ?? 0) + 1);
	}
	const parts = KIND_WORDS.flatMap(([kind, words]) => {
		const count = counts.get(kind);
		return count ? [words(count)] : [];
	});
	const text = parts.join(" · ");
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export type TranscriptRow<T> =
	| { kind: "item"; item: T }
	| { kind: "tool-calls"; items: T[] };

export function groupToolCalls<T>(
	items: readonly T[],
	isToolCall: (item: T) => boolean,
): TranscriptRow<T>[] {
	const rows: TranscriptRow<T>[] = [];
	let run: T[] = [];
	const flush = () => {
		if (run.length === 1 && run[0] !== undefined) {
			rows.push({ kind: "item", item: run[0] });
		} else if (run.length > 1) {
			rows.push({ kind: "tool-calls", items: run });
		}
		run = [];
	};
	for (const item of items) {
		if (isToolCall(item)) {
			run.push(item);
		} else {
			flush();
			rows.push({ kind: "item", item });
		}
	}
	flush();
	return rows;
}

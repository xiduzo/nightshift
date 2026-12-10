export type FileToolCall = { name: string; input: unknown };

export type UseByFile = {
	kind: "read";
	path: string;
	found: boolean;
	way: "file";
};

const MAX_PATHS = 5;
const MAX_STRINGS = 50;
const MAX_DEPTH = 4;

const OWN_TOOL = /(?:^|_)(?:search|read)_knowledge$/;
const CHANGING_TOOL = /write|edit|patch|create|delete|remove|rename|move/i;
const HANDING_TOOL = /^(?:task|agent)$|subagent|todo/i;
const PATH_END = /[\s"'`;|&<>()]/;
const PATTERN = /[*?[\]{}]/;
const braced = (name: string) => [`$${name}`, `$\{${name}}`];
const FOLDER_VARIABLES = braced("NS_KNOWLEDGE");
const HOME = /^(?:\/Users\/[^/]+|\/home\/[^/]+|\/root)(?=\/)/;
const HOME_WORDS = ["~", ...braced("HOME")];

function stringsOf(value: unknown, depth = 0, into: string[] = []): string[] {
	if (into.length >= MAX_STRINGS || depth > MAX_DEPTH) return into;
	if (typeof value === "string") into.push(value);
	else if (Array.isArray(value)) {
		for (const each of value) stringsOf(each, depth + 1, into);
	} else if (typeof value === "object" && value !== null) {
		for (const each of Object.values(value)) stringsOf(each, depth + 1, into);
	}
	return into;
}

function inside(rest: string): string | null {
	const parts: string[] = [];
	for (const part of rest.split("/")) {
		if (part === "" || part === ".") continue;
		if (part === "..") return null;
		if (PATTERN.test(part)) break;
		parts.push(part);
	}
	return parts.join("/");
}

function namedIn(text: string, prefix: string, escaped: boolean): string[] {
	const paths: string[] = [];
	let at = text.indexOf(prefix);
	while (at !== -1) {
		const after = at + prefix.length;
		let end = after;
		if (at === 0) end = text.length;
		else {
			while (end < text.length) {
				const char = text[end] ?? "";
				if (escaped && char === "\\" && end + 1 < text.length) end += 2;
				else if (PATH_END.test(char)) break;
				else end++;
			}
		}
		const rest = text.slice(after, end);
		if (rest === "" || rest.startsWith("/")) {
			const path = inside(escaped ? rest.replace(/\\(.)/g, "$1") : rest);
			if (path !== null) paths.push(path.replace(/[.,:]+$/, "").trim());
		}
		at = text.indexOf(prefix, Math.max(end, after));
	}
	return paths;
}

export function knowledgePathsNamed(
	folder: string,
	call: FileToolCall,
): string[] {
	const root = folder.replace(/\/+$/, "");
	if (
		root === "" ||
		OWN_TOOL.test(call.name) ||
		CHANGING_TOOL.test(call.name) ||
		HANDING_TOOL.test(call.name)
	) {
		return [];
	}
	const rest = HOME.test(root) ? root.replace(HOME, "") : null;
	const roots = [
		root,
		...(rest === null ? [] : HOME_WORDS.map((word) => `${word}${rest}`)),
	];
	const found = new Set<string>();
	for (const text of stringsOf(call.input)) {
		for (const each of roots) {
			for (const path of namedIn(text, each, false)) found.add(path);
			const quoted = each.replace(/ /g, "\\ ");
			if (quoted === each) continue;
			for (const path of namedIn(text, quoted, true)) found.add(path);
		}
		for (const variable of FOLDER_VARIABLES) {
			for (const path of namedIn(text, variable, false)) found.add(path);
		}
	}
	return [...found].slice(0, MAX_PATHS);
}

export function usesByFile(
	folder: string,
	files: ReadonlySet<string>,
	call: FileToolCall,
): UseByFile[] {
	return knowledgePathsNamed(folder, call).map((path) => ({
		kind: "read",
		path,
		found: files.has(path),
		way: "file",
	}));
}

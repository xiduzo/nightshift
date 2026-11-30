export type TextKind = "template" | "command" | "rule";

export type NodeText = {
	at: string;
	kind?: "command" | "rule";
	also?: readonly string[];
	self?: true;
};

export type TextField = {
	at: string;
	kind: TextKind;
	also: readonly string[];
	self: boolean;
};

export type HeldText = TextField & { text: string };

export type TextRewrite = (text: string, field: TextField) => string;

type Branch = { field?: TextField; keys: Map<string, Branch> };

const trees = new WeakMap<readonly NodeText[], Branch>();

const keysOf = (at: string): string[] =>
	at.match(/\[\]|\{\}|[^.[\]{}]+/g) ?? [];

function treeOf(texts: readonly NodeText[]): Branch {
	const known = trees.get(texts);
	if (known) return known;
	const tree: Branch = { keys: new Map() };
	for (const text of texts) {
		let branch = tree;
		for (const key of keysOf(text.at)) {
			let next = branch.keys.get(key);
			if (!next) {
				next = { keys: new Map() };
				branch.keys.set(key, next);
			}
			branch = next;
		}
		branch.field = {
			at: text.at,
			kind: text.kind ?? "template",
			also: text.also ?? [],
			self: text.self === true,
		};
	}
	trees.set(texts, tree);
	return tree;
}

function mapBranch(
	value: unknown,
	branch: Branch,
	rewrite: TextRewrite,
): unknown {
	if (typeof value === "string")
		return branch.field ? rewrite(value, branch.field) : value;
	if (typeof value !== "object" || value === null) return value;
	if (Array.isArray(value)) {
		const each = branch.keys.get("[]");
		if (!each) return value;
		const items = value.map((item) => mapBranch(item, each, rewrite));
		return items.some((item, index) => item !== value[index]) ? items : value;
	}
	const record = value as Record<string, unknown>;
	let out = record;
	const set = (key: string, next: unknown) => {
		if (next !== out[key]) out = { ...out, [key]: next };
	};
	for (const [key, next] of branch.keys) {
		if (key === "{}") {
			for (const [name, item] of Object.entries(record))
				set(name, mapBranch(item, next, rewrite));
		} else if (key !== "[]" && Object.hasOwn(record, key)) {
			const item = record[key];
			if (item !== undefined) set(key, mapBranch(item, next, rewrite));
		}
	}
	return out;
}

export function mapTexts<T>(
	value: T,
	texts: readonly NodeText[],
	rewrite: TextRewrite,
): T {
	return mapBranch(value, treeOf(texts), rewrite) as T;
}

export function textsIn(
	value: unknown,
	texts: readonly NodeText[],
): HeldText[] {
	const found: HeldText[] = [];
	mapBranch(value, treeOf(texts), (text, field) => {
		found.push({ ...field, text });
		return text;
	});
	return found;
}

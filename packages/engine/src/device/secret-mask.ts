import { isDeepStrictEqual } from "node:util";

export const SECRET_MASK = "•••";

export type SecretMask = {
	text(text: string): string;
	json(value: unknown, where?: "all" | "values"): unknown;
	jsonText(text: string): string;
};

type Document = { data: object | string; strings: readonly string[] };

export function secretForms(values: readonly string[]): string[] {
	return [
		...new Set(
			values.flatMap((value) => (value === "" ? [] : [value, inJson(value)])),
		),
	].sort((a, b) => b.length - a.length);
}

export function secretMask(values: readonly string[]): SecretMask {
	const forms = secretForms(values);
	const across = secretForms(values.filter(runsAcross));
	const documents: Document[] = values.flatMap((value) => {
		const data = jsonIn(value);
		return data === undefined || Object.keys(data).length === 0
			? []
			: [{ data, strings: stringsOf(JSON.stringify(data)) }];
	});
	const within = (written: string) => ({
		forms: forms.filter((form) => written.includes(inJson(form))),
		documents: documents.filter(({ strings }) =>
			strings.every((string) => written.includes(string)),
		),
	});
	const json: SecretMask["json"] = (value, where = "all") => {
		let found = { forms, documents };
		try {
			found = within(JSON.stringify(value) ?? "");
		} catch {}
		return found.forms.length + found.documents.length === 0
			? value
			: hideJson(value, found, where);
	};
	return {
		text: (text) => replaced(text, forms),
		json,
		jsonText(text) {
			const plain = replaced(text, forms);
			const written = withPlainEscapes(text);
			const found = within(written);
			if (plain === text && found.forms.length + found.documents.length === 0) {
				return text;
			}
			const data = jsonIn(text);
			if (data === undefined) return plain;
			try {
				const hidden = hideJson(data, found, "all");
				const read = jsonIn(plain);
				if (read !== undefined && isDeepStrictEqual(read, hidden)) return plain;
				return replaced(JSON.stringify(hidden), across);
			} catch {
				return found.documents.length > 0
					? SECRET_MASK
					: replaced(written, forms);
			}
		},
	};
}

export function redactText(text: string, values: readonly string[]): string {
	return replaced(text, secretForms(values));
}

function replaced(text: string, forms: readonly string[]): string {
	let out = text;
	for (const form of forms) {
		if (form.length <= out.length) out = out.replaceAll(form, SECRET_MASK);
	}
	return out;
}

function hideJson(
	value: unknown,
	found: { forms: readonly string[]; documents: readonly Document[] },
	where: "all" | "values",
): unknown {
	const strings = new Set<unknown>();
	const objects: object[] = [];
	for (const { data } of found.documents) {
		if (typeof data === "string") strings.add(data);
		else objects.push(data);
	}
	const text = (item: string) =>
		strings.has(item) ? SECRET_MASK : replaced(item, found.forms);
	const work: { from: object; to: object }[] = [];
	const made = new Map<object, object>();
	const hide = (item: unknown): unknown => {
		if (typeof item === "string") return text(item);
		if (typeof item !== "object" || item === null) return item;
		if (objects.some((object) => isSame(object, item))) return SECRET_MASK;
		const before = made.get(item);
		if (before) return before;
		const to = Array.isArray(item) ? new Array(item.length) : {};
		made.set(item, to);
		work.push({ from: item, to });
		return to;
	};
	const out = hide(value);
	for (let next = work.pop(); next; next = work.pop()) {
		const { from, to } = next;
		if (Array.isArray(from)) {
			for (let i = 0; i < from.length; i++) {
				Reflect.set(to, i, hide(from[i]));
			}
			continue;
		}
		for (const [key, field] of Object.entries(from)) {
			const name = where === "all" ? text(key) : key;
			const hidden = hide(field);
			if (name !== "__proto__") Reflect.set(to, name, hidden);
			else {
				Object.defineProperty(to, name, {
					value: hidden,
					enumerable: true,
					configurable: true,
					writable: true,
				});
			}
		}
	}
	return out;
}

function isSame(document: object, item: object): boolean {
	return (
		Array.isArray(document) === Array.isArray(item) &&
		Object.keys(document).length === Object.keys(item).length &&
		isDeepStrictEqual(document, item)
	);
}

function jsonIn(text: string): object | string | undefined {
	try {
		const value: unknown = JSON.parse(text);
		return (typeof value === "object" && value !== null) ||
			typeof value === "string"
			? value
			: undefined;
	} catch {
		return undefined;
	}
}

function stringsOf(json: string): readonly string[] {
	return json.match(/"(?:[^"\\]|\\.)*"/g) ?? [];
}

function inJson(text: string): string {
	return JSON.stringify(text).slice(1, -1);
}

function withPlainEscapes(text: string): string {
	if (!/\\[u/]/.test(text)) return text;
	return text.replace(/(?:\\u[0-9a-fA-F]{4})+|\\[^u]/g, (part) => {
		if (part === "\\/") return "/";
		return part.startsWith("\\u") ? inJson(JSON.parse(`"${part}"`)) : part;
	});
}

function runsAcross(value: string): boolean {
	return (
		value.includes('"') &&
		!/^(?:true|false|null|[-+.\deE\s{}[\],:"])*$/.test(value)
	);
}

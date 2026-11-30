import { inspect } from "node:util";
import { SECRET_MASK, type SecretMask } from "./secret-mask";

const WORDS = ["message", "stack", "name", "cause"];

export function redactError(error: unknown, mask: SecretMask): unknown {
	try {
		return holds(error, mask) ? hide(error, mask, new Map()) : error;
	} catch {
		return plainError(error, mask);
	}
}

function hide(
	value: unknown,
	mask: SecretMask,
	made: Map<object, unknown>,
): unknown {
	if (typeof value === "string") return mask.text(value);
	if (typeof value !== "object" || value === null) return value;
	if (made.has(value)) return made.get(value);
	const inside = (field: unknown) => hide(field, mask, made);
	if (Array.isArray(value)) {
		const list: unknown[] = [];
		made.set(value, list);
		for (const item of value) list.push(inside(item));
		return list;
	}
	if (isPlain(value)) {
		const object = {};
		made.set(value, object);
		for (const [key, field] of Object.entries(value)) {
			put(object, mask.text(key), inside(field), true);
		}
		return object;
	}
	if (!(value instanceof Error)) {
		return holds(value, mask) ? SECRET_MASK : value;
	}
	const error = canChange(value, mask) ? value : shellOf(value, mask);
	made.set(value, error);
	for (const [name, field] of fieldsOf(value)) {
		const hidden = holds(field, mask) ? inside(field) : field;
		if (error !== value || hidden !== field) {
			put(
				error,
				name,
				hidden,
				Object.prototype.propertyIsEnumerable.call(value, name),
			);
		}
	}
	if (error === value || readsAsError(error)) return error;
	const plain = plainError(value, mask);
	made.set(value, plain);
	return plain;
}

function holds(value: unknown, mask: SecretMask): boolean {
	const seen = new Set<unknown>();
	const work = [value];
	while (work.length > 0) {
		const next = work.pop();
		if (typeof next === "string" && mask.text(next) !== next) return true;
		if (typeof next !== "object" || next === null || seen.has(next)) continue;
		seen.add(next);
		if (Array.isArray(next)) for (const item of next) work.push(item);
		else if (next instanceof Error || isPlain(next)) {
			for (const [name, field] of fieldsOf(next)) {
				if (typeof name === "string" && isPlain(next)) work.push(name);
				work.push(field);
			}
		} else work.push(wordsOf(next));
	}
	return false;
}

function fieldsOf(value: object): [string | symbol, unknown][] {
	const names = new Set([
		...Reflect.ownKeys(value),
		...(value instanceof Error ? WORDS : []),
	]);
	return [...names].flatMap((name): [string | symbol, unknown][] => {
		try {
			return Reflect.has(value, name) ? [[name, Reflect.get(value, name)]] : [];
		} catch {
			return [];
		}
	});
}

function wordsOf(value: object): string {
	if (ArrayBuffer.isView(value)) {
		return Buffer.from(
			value.buffer,
			value.byteOffset,
			value.byteLength,
		).toString();
	}
	const items =
		Symbol.iterator in value ? [...(value as Iterable<unknown>)] : [];
	return inspect([value, items], {
		depth: 8,
		maxArrayLength: null,
		maxStringLength: null,
	});
}

function isPlain(value: object): boolean {
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

function put(
	target: object,
	name: string | symbol,
	value: unknown,
	enumerable: boolean,
): void {
	Object.defineProperty(target, name, {
		value,
		enumerable,
		configurable: true,
		writable: true,
	});
}

function canChange(error: Error, mask: SecretMask): boolean {
	return fieldsOf(error).every(
		([name, field]) =>
			!holds(field, mask) ||
			(Object.getOwnPropertyDescriptor(error, name)?.configurable ??
				Object.isExtensible(error)),
	);
}

function shellOf(error: Error, mask: SecretMask): Error {
	return error instanceof DOMException
		? new DOMException(mask.text(error.message), mask.text(error.name))
		: Object.setPrototypeOf(new Error(), Object.getPrototypeOf(error));
}

function readsAsError(error: Error): boolean {
	try {
		return typeof error.name === "string" && typeof `${error}` === "string";
	} catch {
		return false;
	}
}

function plainError(error: unknown, mask: SecretMask): Error {
	const word = (name: string) => {
		try {
			const value = Reflect.get(Object(error), name);
			return typeof value === "string" ? mask.text(value) : null;
		} catch {
			return null;
		}
	};
	const plain = new Error(word("message") ?? SECRET_MASK);
	plain.name = word("name") ?? plain.name;
	return plain;
}

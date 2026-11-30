import { eventIterator } from "@orpc/server";
import { z } from "zod";

export type OutputMismatch = { issues: readonly unknown[]; value: unknown };

let report = (mismatch: OutputMismatch): void => {
	console.warn(
		"[api] a reply does not match its output schema:",
		JSON.stringify(mismatch.issues.slice(0, 5)),
	);
};

export function onOutputMismatch(
	handler: (mismatch: OutputMismatch) => void,
): () => void {
	const previous = report;
	report = handler;
	return () => {
		report = previous;
	};
}

export function output<S extends z.ZodType>(schema: S): S {
	const described = Object.create(schema) as S;
	const standard = schema["~standard"];
	Object.defineProperty(described, "~standard", {
		value: {
			...standard,
			async validate(value: unknown) {
				const result = await standard.validate(value);
				if (result.issues) report({ issues: result.issues, value });
				return { value };
			},
		},
	});
	const meta = z.globalRegistry.get(schema);
	if (meta) z.globalRegistry.add(described, meta);
	return described;
}

export function stream<S extends z.ZodType>(events: S) {
	const schema = eventIterator(events);
	const standard = schema["~standard"];
	return {
		...schema,
		"~standard": {
			...standard,
			validate: (iterator: unknown) => ({ value: iterator }),
		},
	} as typeof schema;
}

export type Same<A, B> =
	(<T>() => T extends Flat<A> ? 1 : 2) extends <T>() => T extends Flat<B>
		? 1
		: 2
		? true
		: false;

type Flat<T, Depth extends unknown[] = []> = Depth["length"] extends 8
	? T
	: T extends object
		? { [K in keyof T]: Flat<T[K], [...Depth, unknown]> }
		: T;

export function exact<T>() {
	return <S extends z.ZodType>(
		schema: S &
			(Same<z.output<S>, T> extends true
				? unknown
				: { "the schema's output differs from": T }),
	): S => schema;
}

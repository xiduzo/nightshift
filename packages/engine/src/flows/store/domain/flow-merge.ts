import { type FlowSource, isRecord, suffixedName } from "@nightshift/flows";
import { same } from "./flow-json";

export type FlowMergePlan = {
	flows: Record<string, string>;
	schedules: Record<string, string>;
};

const MAX_NAME = 60;

export function apartNames(
	names: readonly string[],
	apart: string,
	taken: ReadonlySet<string>,
): Record<string, string> {
	const used = new Set(taken);
	const apartName = (name: string) => {
		const base = name.slice(0, MAX_NAME - apart.length - 1).replace(/-+$/, "");
		const free = suffixedName(`${base}-${apart}`, used);
		used.add(free);
		return free;
	};
	return Object.fromEntries(names.map((name) => [name, apartName(name)]));
}

export function withCalls(
	node: unknown,
	flows: Readonly<Record<string, string>>,
): unknown {
	if (!isRecord(node) || node.type !== "call") return node;
	const renamed = <T>(value: T): T | string =>
		typeof value === "string" && Object.hasOwn(flows, value)
			? (flows[value] as string)
			: value;
	const call = { ...node, flow: renamed(node.flow) };
	if (!Array.isArray(node.cascade)) return call;
	return {
		...call,
		cascade: node.cascade.map((tier: unknown) =>
			isRecord(tier) && "flow" in tier
				? { ...tier, flow: renamed(tier.flow) }
				: tier,
		),
	};
}

export function sameFlow(a: FlowSource | undefined, b: FlowSource | undefined) {
	return (
		a !== undefined &&
		b !== undefined &&
		"json" in a &&
		"json" in b &&
		same(a.json, b.json)
	);
}

export function mergedSchedule(
	raw: unknown,
	flows: Readonly<Record<string, string>>,
	persons: Readonly<Record<string, string>>,
): unknown {
	if (!isRecord(raw)) return raw;
	const flow = raw.flow;
	const renamed =
		typeof flow === "string" && Object.hasOwn(flows, flow)
			? { ...raw, flow: flows[flow] }
			: raw;
	return withPerson(renamed, "person", persons);
}

export function withPerson(
	value: unknown,
	field: string,
	persons: Readonly<Record<string, string>>,
): unknown {
	if (!isRecord(value)) return value;
	const person = value[field];
	if (typeof person !== "string" || !Object.hasOwn(persons, person)) {
		return value;
	}
	return { ...value, [field]: persons[person] };
}

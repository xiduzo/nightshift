import {
	FLOW_VERSION,
	type Flow,
	type FlowSources,
	flowNameSchema,
	stableJson,
	suffixedName,
} from "@nightshift/flows";
import * as Y from "yjs";
import type { FlowDocument, FlowHistory } from "../../../../documents";
import {
	type FlowFormat,
	type FlowRevision,
	formatOf,
	readableRevision,
	same,
} from "../../domain/flow-json";

export type FlowMaps = FlowDocument & {
	readonly flows: Y.Map<unknown>;
	readonly schedules: Y.Map<unknown>;
	readonly scheduleOrder: Y.Array<string>;
	readonly notices: Y.Map<unknown>;
	readonly meta: Y.Map<unknown>;
};

export function mapsOf(document: FlowDocument): FlowMaps {
	const { doc } = document.current;
	return {
		...document,
		flows: doc.getMap("flows"),
		schedules: doc.getMap("schedules"),
		scheduleOrder: doc.getArray("scheduleOrder"),
		notices: doc.getMap("notices"),
		meta: doc.getMap("meta"),
	};
}

const STRUCTURE = new Set(["version", "nodes", "edges", "sections"]);
const SCALAR_ORDER = [
	"description",
	"inputs",
	"outputs",
	"variables",
	"policy",
	"devices",
	"start",
];

export type FlowEntry = {
	flowId: string;
	name: string;
	stored: string;
	createdAt: number;
	format: FlowFormat;
	map: Y.Map<unknown>;
};

export function flowEntries(document: FlowDocument): FlowEntry[] {
	return scanFlows(document).entries;
}

export function scanFlows(document: FlowDocument): {
	entries: FlowEntry[];
	copies: Map<string, string[]>;
} {
	const maps = mapsOf(document);
	const all: Omit<FlowEntry, "name">[] = [];
	for (const [flowId, value] of maps.flows.entries()) {
		if (!(value instanceof Y.Map)) continue;
		const map = value as Y.Map<unknown>;
		const stored = map.get("name");
		const version = map.get("version");
		const createdAt = map.get("createdAt");
		if (typeof stored !== "string" || !flowNameSchema.safeParse(stored).success)
			continue;
		if (typeof version !== "number" || typeof createdAt !== "number") continue;
		const format = formatOf(version);
		if (format !== "newer" && !readable(map)) continue;
		all.push({ flowId, stored, createdAt, format, map });
	}
	all.sort((a, b) =>
		a.createdAt !== b.createdAt
			? a.createdAt - b.createdAt
			: a.flowId < b.flowId
				? -1
				: 1,
	);
	const copies = new Map<string, string[]>();
	const counts = new Map<string, number>();
	for (const entry of all) {
		counts.set(entry.stored, (counts.get(entry.stored) ?? 0) + 1);
	}
	const seen: { entry: Omit<FlowEntry, "name">; json: string }[] = [];
	const entries = all.filter((entry) => {
		if (entry.format === "newer" || (counts.get(entry.stored) ?? 0) < 2) {
			return true;
		}
		const json = stableJson(flowJson(entry.map));
		const original = seen.find(
			(other) => other.entry.stored === entry.stored && other.json === json,
		);
		if (!original) {
			seen.push({ entry, json });
			return true;
		}
		const flowId = original.entry.flowId;
		copies.set(flowId, [...(copies.get(flowId) ?? []), entry.flowId]);
		return false;
	});
	const taken = new Set(entries.map((entry) => entry.stored));
	const owners = new Set<string>();
	return {
		copies,
		entries: entries.map((entry) => {
			if (!owners.has(entry.stored)) {
				owners.add(entry.stored);
				return { ...entry, name: entry.stored };
			}
			const name = suffixedName(entry.stored, taken);
			taken.add(name);
			return { ...entry, name };
		}),
	};
}

function readable(map: Y.Map<unknown>): boolean {
	return (
		["scalars", "nodes", "edges", "sections"].every(
			(key) => map.get(key) instanceof Y.Map,
		) &&
		["nodeOrder", "edgeOrder", "sectionOrder"].every(
			(key) => map.get(key) instanceof Y.Array,
		)
	);
}

export type LastRevision = {
	readonly id: string;
	readonly key: number | bigint;
};

export type LastRevisions = ReadonlyMap<string, LastRevision>;

export const NO_REVISIONS: LastRevisions = new Map();

function revisionKey(flow: unknown): number | bigint {
	return Bun.hash(stableJson(flow));
}

export function flowSources(
	document: FlowDocument,
	revisions: LastRevisions,
): FlowSources {
	const sources: FlowSources = {};
	for (const entry of flowEntries(document).sort((a, b) =>
		a.name < b.name ? -1 : 1,
	)) {
		if (entry.format === "newer") continue;
		const json = flowJson(entry.map);
		const last = revisions.get(entry.flowId);
		sources[entry.name] =
			last !== undefined && last.key === revisionKey(json)
				? { json, revision: last.id }
				: { json };
	}
	return sources;
}

export function lastRevisions(
	document: FlowHistory,
): Map<string, LastRevision> {
	const found = new Map<string, LastRevision>();
	for (const flowId of document.history.doc.share.keys()) {
		const last = lastRevision(document, flowId);
		if (last) found.set(flowId, { id: last.id, key: revisionKey(last.flow) });
	}
	return found;
}

export function flowJson(map: Y.Map<unknown>): Record<string, unknown> {
	const scalars = map.get("scalars") as Y.Map<unknown>;
	const json: Record<string, unknown> = { version: map.get("version") };
	const keys = [
		...SCALAR_ORDER.filter((key) => scalars.has(key)),
		...[...scalars.keys()].filter((key) => !SCALAR_ORDER.includes(key)).sort(),
	];
	for (const key of keys) json[key] = structuredClone(scalars.get(key));
	json.nodes = orderedItems(map, "nodes", "nodeOrder");
	json.edges = orderedItems(map, "edges", "edgeOrder");
	if (map.get("hasSections") === true) {
		json.sections = orderedItems(map, "sections", "sectionOrder");
	}
	return json;
}

function orderedItems(
	map: Y.Map<unknown>,
	itemsKey: string,
	orderKey: string,
): unknown[] {
	const store = map.get(itemsKey) as Y.Map<unknown>;
	const order = map.get(orderKey) as Y.Array<string>;
	const seen = new Set<string>();
	const items: unknown[] = [];
	for (const key of order.toArray()) {
		if (seen.has(key) || !store.has(key)) continue;
		seen.add(key);
		items.push(structuredClone(store.get(key)));
	}
	for (const key of [...store.keys()].sort()) {
		if (!seen.has(key)) items.push(structuredClone(store.get(key)));
	}
	return items;
}

export function lastRevision(
	document: FlowHistory,
	flowId: string,
): FlowRevision | undefined {
	const list = document.history.doc.getArray(flowId);
	for (let index = list.length - 1; index >= 0; index--) {
		const revision = readableRevision(list.get(index));
		if (revision !== null) return revision;
	}
	return undefined;
}

export function flowRevisions(
	document: FlowHistory,
	flowId: string,
): FlowRevision[] {
	const revisions: FlowRevision[] = [];
	for (const value of document.history.doc.getArray(flowId).toArray()) {
		const revision = readableRevision(value);
		if (revision !== null) revisions.push(revision);
	}
	return revisions;
}

export function flowIdOf(document: FlowDocument, name: string): string | null {
	return (
		flowEntries(document).find((entry) => entry.name === name)?.flowId ?? null
	);
}

export function newFlowMap(
	flows: Y.Map<unknown>,
	flowId: string,
	at: number,
): Y.Map<unknown> {
	const map = new Y.Map<unknown>();
	flows.set(flowId, map);
	map.set("createdAt", at);
	map.set("version", FLOW_VERSION);
	map.set("hasSections", false);
	for (const key of ["scalars", "nodes", "edges", "sections"]) {
		map.set(key, new Y.Map());
	}
	for (const key of ["nodeOrder", "edgeOrder", "sectionOrder"]) {
		map.set(key, new Y.Array());
	}
	return map;
}

export function applyFlow(map: Y.Map<unknown>, flow: Flow): void {
	const scalars = map.get("scalars") as Y.Map<unknown>;
	const wanted = new Map(
		Object.entries(flow).filter(
			([key, value]) => !STRUCTURE.has(key) && value !== undefined,
		),
	);
	for (const key of [...scalars.keys()]) {
		if (!wanted.has(key)) scalars.delete(key);
	}
	for (const [key, value] of wanted) {
		if (!same(scalars.get(key), value)) scalars.set(key, plain(value));
	}
	applyItems(map, "nodes", "nodeOrder", flow.nodes);
	applyItems(map, "edges", "edgeOrder", flow.edges);
	const hasSections = flow.sections !== undefined;
	if (map.get("hasSections") !== hasSections) {
		map.set("hasSections", hasSections);
	}
	applyItems(map, "sections", "sectionOrder", flow.sections ?? []);
}

function applyItems(
	map: Y.Map<unknown>,
	itemsKey: string,
	orderKey: string,
	items: readonly { id: string }[],
): void {
	const store = map.get(itemsKey) as Y.Map<unknown>;
	const keyed = keyedById(items);
	const wanted = new Map(keyed);
	for (const key of [...store.keys()]) {
		if (!wanted.has(key)) store.delete(key);
	}
	for (const [key, item] of keyed) {
		if (!same(store.get(key), item)) store.set(key, plain(item));
	}
	applyOrder(
		map.get(orderKey) as Y.Array<string>,
		keyed.map(([key]) => key),
	);
}

export function keyedById<T extends { id: string }>(
	items: readonly T[],
): [string, T][] {
	const seen = new Map<string, number>();
	return items.map((item) => {
		const count = (seen.get(item.id) ?? 0) + 1;
		seen.set(item.id, count);
		return [count === 1 ? item.id : `${item.id}#${count}`, item];
	});
}

export function applyOrder(
	order: Y.Array<string>,
	wanted: readonly string[],
): void {
	const keep = new Set(wanted);
	const seen = new Set<string>();
	const current = order.toArray();
	for (let index = current.length - 1; index >= 0; index--) {
		const key = current[index] as string;
		const repeated = current.indexOf(key) !== index;
		if (!keep.has(key) || repeated) order.delete(index, 1);
	}
	const rest = order.toArray();
	for (const key of rest) seen.add(key);
	const sameOrder = wanted
		.filter((key) => seen.has(key))
		.every((key, index) => rest[index] === key);
	if (!sameOrder) {
		order.delete(0, order.length);
		order.insert(0, [...wanted]);
		return;
	}
	let position = 0;
	for (const key of wanted) {
		if (rest[position] === key) {
			position++;
			continue;
		}
		order.insert(position, [key]);
		rest.splice(position, 0, key);
		position++;
	}
}

export function orderedKeys(
	store: Y.Map<unknown>,
	order: Y.Array<string>,
): string[] {
	const seen = new Set<string>();
	const keys: string[] = [];
	for (const key of order.toArray()) {
		if (seen.has(key) || !store.has(key)) continue;
		seen.add(key);
		keys.push(key);
	}
	for (const key of [...store.keys()].sort()) {
		if (!seen.has(key)) keys.push(key);
	}
	return keys;
}

export function plain<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

export function copyOf(value: unknown): unknown {
	if (value instanceof Y.Map) {
		const map = new Y.Map<unknown>();
		for (const [key, inner] of value.entries()) map.set(key, copyOf(inner));
		return map;
	}
	if (value instanceof Y.Array) {
		const array = new Y.Array<unknown>();
		array.push(value.toArray().map(copyOf));
		return array;
	}
	return value === undefined ? undefined : structuredClone(value);
}

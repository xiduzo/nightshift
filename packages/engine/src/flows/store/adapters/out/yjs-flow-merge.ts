import { isRecord, suffixedName } from "@nightshift/flows";
import * as Y from "yjs";
import type { FlowDocument, FlowHistory } from "../../../../documents";
import { same } from "../../domain/flow-json";
import {
	apartNames,
	type FlowMergePlan,
	mergedSchedule,
	sameFlow,
	withCalls,
	withPerson,
} from "../../domain/flow-merge";
import {
	copyOf,
	flowEntries,
	flowSources,
	mapsOf,
	NO_REVISIONS,
	orderedKeys,
} from "./yjs-flow-encoding";
import { marked } from "./yjs-notices";

const mergedKey = (projectId: string) => `mergedFrom:${projectId}`;

function flowsMerged(
	source: Pick<FlowDocument, "projectId">,
	destination: FlowDocument,
): boolean {
	return marked(destination, mergedKey(source.projectId));
}

export function planFlowMerge(
	source: FlowDocument,
	destination: FlowDocument,
	persons: Readonly<Record<string, string>> = {},
): FlowMergePlan {
	const plan: FlowMergePlan = { flows: {}, schedules: {} };
	if (flowsMerged(source, destination)) return plan;
	const from = mapsOf(source);
	const into = mapsOf(destination);
	const taken = new Set(
		flowEntries(destination).flatMap((entry) => [entry.name, entry.stored]),
	);
	const theirs = flowSources(destination, NO_REVISIONS);
	const ours = flowSources(source, NO_REVISIONS);
	for (const entry of flowEntries(source)) {
		if (into.flows.has(entry.flowId)) continue;
		if (sameFlow(ours[entry.name], theirs[entry.name])) continue;
		const name = suffixedName(entry.name, taken);
		taken.add(name);
		if (name !== entry.name) plan.flows[entry.name] = name;
	}
	const ids = new Set(into.schedules.keys());
	for (const key of orderedKeys(from.schedules, from.scheduleOrder)) {
		const schedule = mergedSchedule(
			copyOf(from.schedules.get(key)),
			plan.flows,
			persons,
		);
		const there = into.schedules.get(key);
		if (there === undefined) {
			ids.add(key);
			continue;
		}
		if (same(there, schedule)) continue;
		const id = suffixedName(key, ids);
		ids.add(id);
		plan.schedules[key] = id;
	}
	return plan;
}

function apartPlan(
	source: FlowDocument,
	destination: FlowDocument,
	apart: string,
): FlowMergePlan {
	const from = mapsOf(source);
	const into = mapsOf(destination);
	const there = flowEntries(destination);
	const flows = apartNames(
		flowEntries(source).map((entry) => entry.name),
		apart,
		new Set(there.flatMap((entry) => [entry.name, entry.stored])),
	);
	for (const { flowId, name } of flowEntries(source)) {
		const same = there.find((entry) => entry.flowId === flowId);
		if (same) flows[name] = same.name;
	}
	return {
		flows,
		schedules: apartNames(
			orderedKeys(from.schedules, from.scheduleOrder),
			apart,
			new Set(into.schedules.keys()),
		),
	};
}

function renameCalls(
	flow: Y.Map<unknown>,
	names: Readonly<Record<string, string>>,
): void {
	const nodes = flow.get("nodes");
	if (!(nodes instanceof Y.Map)) return;
	for (const [key, node] of [...nodes.entries()]) {
		const renamed = withCalls(node, names);
		if (renamed !== node) nodes.set(key, renamed);
	}
}

export async function mergeFlowDocuments(
	source: FlowHistory,
	destination: FlowHistory,
	options: {
		persons?: Readonly<Record<string, string>>;
		at: number;
		apart?: string;
	},
): Promise<FlowMergePlan> {
	const persons = options.persons ?? {};
	const plan =
		options.apart === undefined
			? planFlowMerge(source, destination, persons)
			: apartPlan(source, destination, options.apart);

	const history = source.history.doc;
	const flowIds = [...history.share.keys()];
	await destination.history.change(() => {
		for (const flowId of flowIds) {
			const revisions = destination.history.doc.getArray(flowId);
			const known = new Set(
				revisions.toArray().flatMap((revision) => {
					const id = (revision as { id?: unknown } | null)?.id;
					return typeof id === "string" ? [id] : [];
				}),
			);
			const added = history
				.getArray(flowId)
				.toArray()
				.filter((revision) => {
					const id = (revision as { id?: unknown } | null)?.id;
					return typeof id !== "string" || !known.has(id);
				})
				.map((revision) => withPerson(copyOf(revision), "personId", persons));
			if (added.length > 0) revisions.push(added);
		}
	});

	if (flowsMerged(source, destination)) return plan;
	const from = mapsOf(source);
	const into = mapsOf(destination);
	const names = new Map(
		flowEntries(source).map((entry) => [entry.flowId, entry.name]),
	);
	await destination.current.change(() => {
		if (into.meta.get("projectId") !== destination.projectId) {
			into.meta.set("projectId", destination.projectId);
		}
		for (const [flowId, value] of from.flows.entries()) {
			if (into.flows.has(flowId)) continue;
			const copy = copyOf(value);
			const stored = value instanceof Y.Map ? value.get("name") : undefined;
			const name =
				names.get(flowId) ??
				(options.apart !== undefined && typeof stored === "string"
					? stored
					: undefined);
			const renamed = name === undefined ? undefined : plan.flows[name];
			if (renamed !== undefined && copy instanceof Y.Map) {
				copy.set("name", renamed);
			}
			into.flows.set(flowId, copy);
			if (options.apart !== undefined && copy instanceof Y.Map) {
				renameCalls(copy, plan.flows);
			}
		}
		for (const key of orderedKeys(from.schedules, from.scheduleOrder)) {
			const id = plan.schedules[key] ?? key;
			const schedule = mergedSchedule(
				copyOf(from.schedules.get(key)),
				plan.flows,
				persons,
			);
			if (into.schedules.has(id)) continue;
			into.schedules.set(
				id,
				isRecord(schedule) && id !== key
					? {
							...schedule,
							id,
							...(options.apart === undefined ? {} : { enabled: false }),
						}
					: schedule,
			);
			into.scheduleOrder.push([id]);
		}
		for (const [key, notice] of from.notices.entries()) {
			if (!into.notices.has(key)) {
				into.notices.set(key, copyOf(notice));
			}
		}
		into.meta.set(mergedKey(source.projectId), options.at);
	});
	return plan;
}

import {
	diffFlows,
	type Flow,
	type FlowDiff,
	type FlowDiffSummary,
	type FlowSources,
	flowDiffSummary,
	loadFlowSource,
	OLDER_FLOW,
	readFlow,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export type StoredRevision = {
	id: string;
	at: number;
	kind: string;
	personId: string | null;
	deviceId: string;
	flow: unknown;
};

export type RevisionName = { id: string; name: string | null };

export type RevisionItem<Kind extends string = string> = {
	id: string;
	at: number;
	kind: Kind;
	person: RevisionName | null;
	device: RevisionName;
	current: boolean;
	changes: FlowDiffSummary | null;
};

export type RevisionView<Kind extends string = string> = {
	revision: RevisionItem<Kind> & {
		flow: Flow | null;
	};
	against: { revisionId: string | null; flow: Flow | null };
	diff: FlowDiff | null;
};

export function revisionNotFound(): Refusal {
	return new Refusal(
		"not-found",
		"This revision does not exist. Open the flow's revisions again.",
	);
}

export function restorableFlow(revision: { flow: unknown }): Flow {
	const read = readFlow(revision.flow);
	if (read.flow !== null) return read.flow;
	throw new Refusal(
		"invalid",
		read.why === "older"
			? `${OLDER_FLOW} You cannot restore it.`
			: "This revision is not a valid flow, so you cannot restore it.",
	);
}

export type HistoryReads<R extends StoredRevision> = {
	sources(): Promise<FlowSources>;
	revisions(): Promise<R[]>;
	persons(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
	devices(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
	notFound(): Error;
};

export async function flowHistory<R extends StoredRevision>(
	name: string,
	read: HistoryReads<R>,
): Promise<{
	items: RevisionItem<R["kind"]>[];
	flows: (Flow | null)[];
	currentFlow: Flow | null;
}> {
	const [sources, revisions] = await Promise.all([
		read.sources(),
		read.revisions(),
	]);
	const source = sources[name];
	if (source === undefined) throw read.notFound();
	const current = "json" in source ? (source.revision ?? null) : null;
	const parsed = revisions.map(({ flow }) => readFlow(flow).flow);
	const [persons, devices] = await Promise.all([
		read.persons(
			revisions.flatMap((revision) =>
				revision.personId === null ? [] : [revision.personId],
			),
		),
		read.devices(revisions.map((revision) => revision.deviceId)),
	]);
	const items = revisions.map((revision, index): RevisionItem<R["kind"]> => {
		const before = index > 0 ? parsed[index - 1] : null;
		const after = parsed[index];
		return {
			id: revision.id,
			at: revision.at,
			kind: revision.kind,
			person:
				revision.personId === null
					? null
					: {
							id: revision.personId,
							name: persons.get(revision.personId) ?? null,
						},
			device: {
				id: revision.deviceId,
				name: devices.get(revision.deviceId) ?? null,
			},
			current: revision.id === current,
			changes:
				before && after ? flowDiffSummary(diffFlows(before, after)) : null,
		};
	});
	const currentFlow = loadFlowSource(sources, name).flow;
	return { items, flows: parsed, currentFlow };
}

export function revisionView<Kind extends string>(
	history: {
		items: RevisionItem<Kind>[];
		flows: (Flow | null)[];
		currentFlow: Flow | null;
	},
	revisionId: string,
	against: string | undefined,
): RevisionView<Kind> {
	const { items, flows: parsed, currentFlow } = history;
	const index = items.findIndex((item) => item.id === revisionId);
	const item = items[index];
	if (item === undefined) throw revisionNotFound();
	const flow = parsed[index] ?? null;
	let base: Flow | null = currentFlow;
	if (against !== undefined) {
		const other = items.findIndex((candidate) => candidate.id === against);
		if (other === -1) throw revisionNotFound();
		base = parsed[other] ?? null;
	}
	return {
		revision: { ...item, flow },
		against: { revisionId: against ?? null, flow: base },
		diff: flow && base ? diffFlows(base, flow) : null,
	};
}

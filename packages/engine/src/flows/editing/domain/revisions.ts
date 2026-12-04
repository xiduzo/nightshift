import {
	diffFlows,
	FLOW_DIFF_VERSION,
	type Flow,
	type FlowDiff,
	type FlowDiffSummary,
	type FlowSource,
	type FlowSources,
	flowDiffSummary,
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
	changes?: {
		version: number;
		before: string;
		summary: FlowDiffSummary | null;
	};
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

export type RevisionChanges = {
	between(
		before: StoredRevision | undefined,
		after: StoredRevision,
	): FlowDiffSummary | null;
};

const CHANGES_KEPT = 5000;

export function revisionChanges(kept = CHANGES_KEPT): RevisionChanges {
	const known = new Map<string, FlowDiffSummary | null>();
	let last: { id: string; flow: Flow | null } | null = null;
	const flowOf = (revision: StoredRevision): Flow | null =>
		last?.id === revision.id ? last.flow : readFlow(revision.flow).flow;
	return {
		between(before, after) {
			if (before === undefined) return null;
			const stored = after.changes;
			if (
				stored?.version === FLOW_DIFF_VERSION &&
				stored.before === before.id
			) {
				return stored.summary;
			}
			const key = `${before.id}>${after.id}`;
			const found = known.get(key);
			if (found !== undefined) {
				known.delete(key);
				known.set(key, found);
				return found;
			}
			const older = flowOf(before);
			const newer = flowOf(after);
			last = { id: after.id, flow: newer };
			const changes =
				older && newer ? flowDiffSummary(diffFlows(older, newer)) : null;
			known.set(key, changes);
			if (known.size > kept) {
				const oldest = known.keys().next();
				if (!oldest.done) known.delete(oldest.value);
			}
			return changes;
		},
	};
}

async function historyOf<R extends StoredRevision>(
	name: string,
	read: HistoryReads<R>,
): Promise<{ source: FlowSource; revisions: R[]; current: string | null }> {
	const [sources, revisions] = await Promise.all([
		read.sources(),
		read.revisions(),
	]);
	const source = sources[name];
	if (source === undefined) throw read.notFound();
	const current = "json" in source ? (source.revision ?? null) : null;
	return { source, revisions, current };
}

async function namesOf<R extends StoredRevision>(
	revisions: readonly R[],
	read: HistoryReads<R>,
) {
	const [persons, devices] = await Promise.all([
		read.persons(
			revisions.flatMap((revision) =>
				revision.personId === null ? [] : [revision.personId],
			),
		),
		read.devices(revisions.map((revision) => revision.deviceId)),
	]);
	return { persons, devices };
}

function itemOf<R extends StoredRevision>(
	revision: R,
	current: string | null,
	names: {
		persons: ReadonlyMap<string, string>;
		devices: ReadonlyMap<string, string>;
	},
	changes: FlowDiffSummary | null,
): RevisionItem<R["kind"]> {
	return {
		id: revision.id,
		at: revision.at,
		kind: revision.kind,
		person:
			revision.personId === null
				? null
				: {
						id: revision.personId,
						name: names.persons.get(revision.personId) ?? null,
					},
		device: {
			id: revision.deviceId,
			name: names.devices.get(revision.deviceId) ?? null,
		},
		current: revision.id === current,
		changes,
	};
}

export async function flowHistory<R extends StoredRevision>(
	name: string,
	read: HistoryReads<R>,
	changes: RevisionChanges,
): Promise<RevisionItem<R["kind"]>[]> {
	const { revisions, current } = await historyOf(name, read);
	const names = await namesOf(revisions, read);
	return revisions.map((revision, index) =>
		itemOf(
			revision,
			current,
			names,
			changes.between(revisions[index - 1], revision),
		),
	);
}

export async function flowRevisionView<R extends StoredRevision>(
	name: string,
	read: HistoryReads<R>,
	changes: RevisionChanges,
	request: { revisionId: string; against: string | undefined },
): Promise<RevisionView<R["kind"]>> {
	const { source, revisions, current } = await historyOf(name, read);
	const index = revisions.findIndex(
		(revision) => revision.id === request.revisionId,
	);
	const revision = revisions[index];
	if (revision === undefined) throw revisionNotFound();
	const { against } = request;
	let base: Flow | null;
	if (against === undefined) {
		base = "json" in source ? readFlow(source.json).flow : null;
	} else {
		const other = revisions.find((candidate) => candidate.id === against);
		if (other === undefined) throw revisionNotFound();
		base = readFlow(other.flow).flow;
	}
	const names = await namesOf([revision], read);
	const flow = readFlow(revision.flow).flow;
	return {
		revision: {
			...itemOf(
				revision,
				current,
				names,
				changes.between(revisions[index - 1], revision),
			),
			flow,
		},
		against: { revisionId: against ?? null, flow: base },
		diff: flow && base ? diffFlows(base, flow) : null,
	};
}

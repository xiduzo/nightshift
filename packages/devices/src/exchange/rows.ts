import type { RunRows, SyncCursors } from "../contract";

export {
	ForeignRowsError,
	MissingFlowCopyError,
	MissingProjectError,
} from "@nightshift/engine";

export const NO_ROWS: RunRows = {
	runs: [],
	flows: [],
	steps: [],
	sessions: [],
	events: [],
	spends: [],
};

export function mergeCursors(into: SyncCursors, by: SyncCursors): SyncCursors {
	const merged: SyncCursors = { ...into };
	for (const [spaceId, walkers] of Object.entries(by)) {
		const current = { ...merged[spaceId] };
		for (const [walkerId, seq] of Object.entries(walkers)) {
			current[walkerId] = Math.max(current[walkerId] ?? 0, seq);
		}
		merged[spaceId] = current;
	}
	return merged;
}

export function isEmpty(rows: RunRows): boolean {
	return rows.events.length === 0 && rows.spends.length === 0;
}

export type SentRows = { ids: Set<string>; spends: Map<string, number> };

export function sentRows(): SentRows {
	return { ids: new Set(), spends: new Map() };
}

export function markSent(sent: SentRows, rows: RunRows): void {
	for (const r of rows.runs) sent.ids.add(r.id);
	for (const f of rows.flows) sent.ids.add(f.hash);
	for (const s of rows.steps) sent.ids.add(s.id);
	for (const s of rows.sessions) sent.ids.add(s.id);
	for (const s of rows.spends) sent.spends.set(s.sessionId, s.at);
}

export function forgetSent(sent: SentRows): void {
	sent.ids.clear();
	sent.spends.clear();
}

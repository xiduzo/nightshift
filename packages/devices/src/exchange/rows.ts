import type { RunRows, SyncCursors } from "../contract";

export { ForeignRowsError, MissingProjectError } from "@nightshift/engine";

export const NO_ROWS: RunRows = {
	runs: [],
	steps: [],
	sessions: [],
	events: [],
};

export type PeerRows = Omit<RunRows, "sessions"> & {
	sessions: Omit<RunRows["sessions"][number], "prompt">[];
};

export function onTheWire(rows: PeerRows): RunRows {
	return {
		...rows,
		sessions: rows.sessions.map((session) => ({ ...session, prompt: "" })),
	};
}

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
	return rows.events.length === 0;
}

export function markSent(sent: Set<string>, rows: RunRows): void {
	for (const r of rows.runs) sent.add(r.id);
	for (const s of rows.steps) sent.add(s.id);
	for (const s of rows.sessions) sent.add(s.id);
}

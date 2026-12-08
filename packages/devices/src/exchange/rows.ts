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

export const SENT_RUNS = 500;
export const SENT_FLOWS = 500;

export type SentRows = {
	ids: Set<string>;
	spends: Map<string, number>;
	runs: Map<string, Set<string>>;
	flows: Set<string>;
};

export function sentRows(): SentRows {
	return {
		ids: new Set(),
		spends: new Map(),
		runs: new Map(),
		flows: new Set(),
	};
}

function touch<T>(map: Map<string, T>, key: string, fresh: () => T): T {
	const value = map.get(key) ?? fresh();
	map.delete(key);
	map.set(key, value);
	return value;
}

function dropRun(sent: SentRows, runId: string): void {
	for (const id of sent.runs.get(runId) ?? []) {
		sent.ids.delete(id);
		sent.spends.delete(id);
	}
	sent.runs.delete(runId);
}

function endRun(sent: SentRows, runId: string): void {
	for (const id of sent.runs.get(runId) ?? []) {
		if (id === runId) continue;
		sent.ids.delete(id);
		sent.spends.delete(id);
	}
	if (sent.ids.has(runId)) sent.runs.set(runId, new Set([runId]));
	else sent.runs.delete(runId);
}

function keepFlow(sent: SentRows, hash: string): void {
	sent.flows.delete(hash);
	sent.flows.add(hash);
	sent.ids.add(hash);
}

export function markSent(sent: SentRows, rows: RunRows): void {
	const ofRun = (runId: string, id: string, row = true) => {
		touch(sent.runs, runId, () => new Set<string>()).add(id);
		if (row) sent.ids.add(id);
	};
	for (const f of rows.flows) keepFlow(sent, f.hash);
	for (const r of rows.runs) {
		ofRun(r.id, r.id);
		for (const hash of [r.flowHash, r.bodyFlowsHash]) {
			if (sent.flows.has(hash)) keepFlow(sent, hash);
		}
	}
	for (const s of rows.steps) ofRun(s.runId, s.id);
	for (const s of rows.sessions) ofRun(s.runId, s.id);
	for (const s of rows.spends) {
		sent.spends.set(s.sessionId, s.at);
		ofRun(s.runId, s.sessionId, false);
	}
	for (const e of rows.events) {
		if (e.type === "RunEnded") endRun(sent, e.runId);
		else if (sent.runs.has(e.runId)) touch(sent.runs, e.runId, () => new Set());
	}
	for (const runId of sent.runs.keys()) {
		if (sent.runs.size <= SENT_RUNS) break;
		dropRun(sent, runId);
	}
	for (const hash of sent.flows) {
		if (sent.flows.size <= SENT_FLOWS) break;
		sent.flows.delete(hash);
		sent.ids.delete(hash);
	}
}

export function forgetSent(sent: SentRows): void {
	sent.ids.clear();
	sent.spends.clear();
	sent.runs.clear();
	sent.flows.clear();
}

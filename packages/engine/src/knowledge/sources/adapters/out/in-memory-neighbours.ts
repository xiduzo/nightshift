import type { Flow, Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import { inMemoryFiles } from "../../../files/adapters/out/in-memory-files";
import { checkReaderReady } from "../../../readers/application/check-reader-ready";
import { inMemorySync } from "../../../sync/adapters/out/in-memory-sync";
import type { SourcesSpace } from "../../application/ports";
import type { SourceRun } from "../../domain/syncs";
import { inMemoryWait } from "./in-memory-wait";

export type InMemorySourcesSpace = SourcesSpace & {
	flows: SourcesSpace["flows"] & { saved: Map<string, Flow | null> };
	schedules: Schedule[];
	runs: SourceRun[];
	devices: { deviceId: string; name: string }[];
	calls: string[];
	noCopyHere(): void;
	devicesHang(): void;
};

export function inMemorySourcesSpace(): InMemorySourcesSpace {
	const saved = new Map<string, Flow | null>();
	let noCopy = false;
	let hangs = false;
	let started = 0;
	const twin: InMemorySourcesSpace = {
		schedules: [],
		runs: [],
		devices: [],
		calls: [],
		noCopyHere: () => {
			noCopy = true;
		},
		devicesHang: () => {
			hangs = true;
		},
		flows: {
			saved,
			async map() {
				twin.calls.push("flows.map");
				return Object.fromEntries(saved);
			},
			async save(_projectId, name, flow) {
				twin.calls.push(`flows.save ${name}`);
				saved.set(name, flow);
				return [];
			},
			async remove(_projectId, name) {
				twin.calls.push(`flows.remove ${name}`);
				saved.delete(name);
			},
		},
		async listSchedules() {
			twin.calls.push("listSchedules");
			if (noCopy) throw new Refusal("not-found", "No copy here.");
			return { schedules: [...twin.schedules] };
		},
		async saveSchedules(_projectId, schedules) {
			twin.calls.push("saveSchedules");
			twin.schedules = [...schedules];
			return undefined;
		},
		async listRuns({ limit }) {
			twin.calls.push(`listRuns ${limit}`);
			return twin.runs.slice(0, limit);
		},
		async startRun({ flowName }) {
			twin.calls.push(`startRun ${flowName}`);
			const run: SourceRun = {
				id: `run-${++started}`,
				status: "running",
				flowName,
				createdAt: 1,
				endedAt: null,
			};
			twin.runs.unshift(run);
			return run;
		},
		async listDevices() {
			twin.calls.push("listDevices");
			return hangs ? new Promise(() => {}) : [...twin.devices];
		},
	};
	return twin;
}

export function inMemorySourcesPorts(sync = inMemorySync()) {
	let clock = 1_000_000;
	return {
		access: inMemoryAccess(),
		space: inMemorySourcesSpace(),
		sync,
		files: inMemoryFiles(sync).reader,
		reconciler: sync.reconciler,
		readers: { ready: checkReaderReady({ documents: sync.documents }) },
		wait: inMemoryWait(),
		device: { id: "device-here", name: "This Mac" },
		now: () => clock,
		setNow(at: number) {
			clock = at;
		},
	};
}

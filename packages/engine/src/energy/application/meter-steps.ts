import {
	energyPerCpuMs,
	growthBySteps,
	type MeasuredKind,
	type ProcessSample,
	type TreeReading,
	treeOf,
	whOf,
} from "../domain/process-meter";
import type { MeasuredSteps, OpenSteps, ProcessMeter } from "./ports";

export type MeterStepsPorts = {
	meter: ProcessMeter;
	steps: OpenSteps;
	measured: MeasuredSteps;
	now(): number;
};

export type MeterSteps = { rootPid: number; wattsPerCore: number };

type Tally = {
	runId: string;
	wh: number;
	kind: MeasuredKind;
	from: number;
	partial: boolean;
};

type Part = { wh: number; kind: MeasuredKind };

const NOTHING: Part = { wh: 0, kind: "measured" };

function partsOf(
	readings: ReadonlyMap<string | null, TreeReading>,
	open: ReadonlySet<string>,
	wattsPerCore: number,
): { own: Map<string, Part>; rest: Part } {
	const own = new Map<string, Part>();
	let rest = NOTHING;
	const perCpuMs = energyPerCpuMs(readings.values());
	for (const [step, reading] of readings) {
		const part = whOf(reading, wattsPerCore, perCpuMs);
		if (step !== null && open.has(step)) {
			own.set(step, part);
			continue;
		}
		rest = {
			wh: rest.wh + part.wh,
			kind: part.kind === "cpu" ? "cpu" : rest.kind,
		};
	}
	return { own, rest };
}

export const meterSteps = (ports: MeterStepsPorts) => {
	let before: Map<number, ProcessSample> | null = null;
	let lastAt: number | null = null;
	const open = new Map<string, Tally>();
	const add = (tally: Tally, part: Part) => {
		if (part.wh <= 0) return;
		tally.wh += part.wh;
		if (part.kind === "cpu") tally.kind = "cpu";
	};
	return async (request: MeterSteps): Promise<void> => {
		const at = ports.now();
		const tree = treeOf(
			await ports.meter.read(request.rootPid),
			request.rootPid,
		);
		const steps = await ports.steps.here();
		const running = new Set(steps.map((step) => step.stepId));
		const parts =
			before === null
				? null
				: partsOf(growthBySteps(before, tree), running, request.wattsPerCore);
		for (const step of steps) {
			const tally = open.get(step.stepId) ?? {
				runId: step.runId,
				wh: 0,
				kind: "measured",
				from: lastAt ?? at,
				partial: parts === null,
			};
			if (parts) {
				add(tally, parts.own.get(step.stepId) ?? NOTHING);
				if (steps.length === 1) add(tally, parts.rest);
			}
			open.set(step.stepId, tally);
		}
		for (const [stepId, tally] of open) {
			if (running.has(stepId)) continue;
			open.delete(stepId);
			if (tally.partial || tally.wh <= 0) continue;
			await ports.measured.record({
				runId: tally.runId,
				stepId,
				wh: tally.wh,
				kind: tally.kind,
				from: tally.from,
				to: at,
			});
		}
		before = new Map(tree.map((sample) => [sample.pid, sample]));
		lastAt = at;
	};
};

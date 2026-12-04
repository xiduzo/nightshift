import { addComputerEnergy, type ComputerEnergy } from "../../contract";
import {
	energyPerCpuMs,
	growthBySteps,
	type ProcessSample,
	type TreeReading,
	whOf,
} from "./process-meter";

export type OpenStep = { runId: string; stepId: string };

export type MeasuredStep = OpenStep &
	ComputerEnergy & { from: number; to: number };

export type MeterReading = {
	tree: readonly ProcessSample[];
	steps: readonly OpenStep[];
	at: number;
	wattsPerCore: number;
};

export type StepMeter = {
	next(reading: MeterReading): MeasuredStep[];
	written(step: MeasuredStep): void;
};

type Tally = ComputerEnergy & { runId: string; from: number; partial: boolean };

const NOTHING: ComputerEnergy = { wh: 0, kind: "measured" };

function partsOf(
	readings: ReadonlyMap<string | null, TreeReading>,
	open: ReadonlySet<string>,
	wattsPerCore: number,
): { own: Map<string, ComputerEnergy>; rest: ComputerEnergy } {
	const own = new Map<string, ComputerEnergy>();
	let rest = NOTHING;
	const perCpuMs = energyPerCpuMs(readings.values());
	for (const [step, reading] of readings) {
		const part = whOf(reading, wattsPerCore, perCpuMs);
		if (step !== null && open.has(step)) {
			own.set(step, part);
			continue;
		}
		rest = addComputerEnergy(rest, part);
	}
	return { own, rest };
}

function added(tally: Tally, part: ComputerEnergy): Tally {
	return part.wh > 0 ? { ...tally, ...addComputerEnergy(tally, part) } : tally;
}

export function createStepMeter(): StepMeter {
	let before: Map<number, ProcessSample> | null = null;
	let lastAt: number | null = null;
	const open = new Map<string, Tally>();
	const unwritten = new Map<string, MeasuredStep>();
	return {
		next({ tree, steps, at, wattsPerCore }) {
			const running = new Set(steps.map((step) => step.stepId));
			const parts =
				before === null
					? null
					: partsOf(growthBySteps(before, tree), running, wattsPerCore);
			for (const step of steps) {
				let tally: Tally = open.get(step.stepId) ?? {
					runId: step.runId,
					wh: 0,
					kind: "measured",
					from: lastAt ?? at,
					partial: parts === null,
				};
				if (parts) {
					tally = added(tally, parts.own.get(step.stepId) ?? NOTHING);
					if (steps.length === 1) tally = added(tally, parts.rest);
				}
				open.set(step.stepId, tally);
			}
			for (const [stepId, tally] of open) {
				if (running.has(stepId)) continue;
				open.delete(stepId);
				if (tally.partial || tally.wh <= 0) continue;
				const { runId, wh, kind, from } = tally;
				unwritten.set(stepId, { runId, stepId, wh, kind, from, to: at });
			}
			before = new Map(tree.map((sample) => [sample.pid, sample]));
			lastAt = at;
			return [...unwritten.values()];
		},
		written(step) {
			unwritten.delete(step.stepId);
		},
	};
}

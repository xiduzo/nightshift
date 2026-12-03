export type ProcessSample = {
	pid: number;
	ppid: number;
	cpuMs: number;
	endedCpuMs: number;
	energyNj: number | null;
	step: string | null;
};

export type TreeReading = {
	cpuMs: number;
	endedCpuMs: number;
	energyNj: number | null;
};

export const MEASURED_KINDS = ["measured", "cpu"] as const;
export type MeasuredKind = (typeof MEASURED_KINDS)[number];

export function treeOf(
	samples: readonly ProcessSample[],
	root: number,
): ProcessSample[] {
	const children = new Map<number, ProcessSample[]>();
	for (const sample of samples) {
		children.set(sample.ppid, [...(children.get(sample.ppid) ?? []), sample]);
	}
	const tree: ProcessSample[] = [];
	const rootSample = samples.find((sample) => sample.pid === root);
	const queue = rootSample ? [rootSample] : [];
	const seen = new Set<number>();
	while (queue.length > 0) {
		const next = queue.shift();
		if (!next || seen.has(next.pid)) continue;
		seen.add(next.pid);
		tree.push(next);
		queue.push(...(children.get(next.pid) ?? []));
	}
	return tree;
}

function aliveAncestor(
	gone: ProcessSample,
	before: ReadonlyMap<number, ProcessSample>,
	alive: ReadonlySet<number>,
): number | null {
	const seen = new Set<number>();
	let parent = gone.ppid;
	while (!alive.has(parent)) {
		const up = before.get(parent);
		if (!up || seen.has(parent)) return null;
		seen.add(parent);
		parent = up.ppid;
	}
	return parent;
}

function readBefore(
	before: ReadonlyMap<number, ProcessSample>,
	now: readonly ProcessSample[],
): Map<number, number> {
	const alive = new Set(now.map((sample) => sample.pid));
	const counted = new Map<number, number>();
	for (const gone of before.values()) {
		if (alive.has(gone.pid)) continue;
		const ancestor = aliveAncestor(gone, before, alive);
		if (ancestor === null) continue;
		counted.set(
			ancestor,
			(counted.get(ancestor) ?? 0) + gone.cpuMs + gone.endedCpuMs,
		);
	}
	return counted;
}

function stepsOf(now: readonly ProcessSample[]): Map<number, string | null> {
	const byPid = new Map(now.map((sample) => [sample.pid, sample]));
	const steps = new Map<number, string | null>();
	const stepOf = (sample: ProcessSample, seen: Set<number>): string | null => {
		const known = steps.get(sample.pid);
		if (known !== undefined) return known;
		const parent = byPid.get(sample.ppid);
		const step =
			sample.step ??
			(parent && !seen.has(parent.pid)
				? stepOf(parent, seen.add(sample.pid))
				: null);
		steps.set(sample.pid, step);
		return step;
	};
	for (const sample of now) stepOf(sample, new Set());
	return steps;
}

export function growthBySteps(
	before: ReadonlyMap<number, ProcessSample>,
	now: readonly ProcessSample[],
): Map<string | null, TreeReading> {
	const counted = readBefore(before, now);
	const steps = stepsOf(now);
	const readings = new Map<string | null, TreeReading>();
	for (const sample of now) {
		const key = steps.get(sample.pid) ?? null;
		const reading = readings.get(key) ?? {
			cpuMs: 0,
			endedCpuMs: 0,
			energyNj: 0,
		};
		const earlier = before.get(sample.pid);
		reading.cpuMs += Math.max(sample.cpuMs - (earlier?.cpuMs ?? 0), 0);
		reading.endedCpuMs += Math.max(
			sample.endedCpuMs -
				(earlier?.endedCpuMs ?? 0) -
				(counted.get(sample.pid) ?? 0),
			0,
		);
		reading.energyNj =
			reading.energyNj === null || sample.energyNj === null
				? null
				: reading.energyNj +
					Math.max(sample.energyNj - (earlier?.energyNj ?? 0), 0);
		readings.set(key, reading);
	}
	return readings;
}

const NJ_PER_WH = 3.6e12;
const MS_PER_HOUR = 3_600_000;

export function energyPerCpuMs(readings: Iterable<TreeReading>): number | null {
	let energyNj = 0;
	let cpuMs = 0;
	for (const reading of readings) {
		if (reading.energyNj === null) return null;
		energyNj += reading.energyNj;
		cpuMs += reading.cpuMs;
	}
	return cpuMs > 0 ? energyNj / cpuMs : null;
}

export function whOf(
	reading: TreeReading,
	wattsPerCore: number,
	perCpuMs: number | null = energyPerCpuMs([reading]),
): { wh: number; kind: MeasuredKind } {
	const byCpu = (cpuMs: number) => (cpuMs * wattsPerCore) / MS_PER_HOUR;
	if (reading.energyNj === null) {
		return { wh: byCpu(reading.cpuMs + reading.endedCpuMs), kind: "cpu" };
	}
	if (reading.endedCpuMs === 0) {
		return { wh: reading.energyNj / NJ_PER_WH, kind: "measured" };
	}
	if (perCpuMs === null) {
		return {
			wh: reading.energyNj / NJ_PER_WH + byCpu(reading.endedCpuMs),
			kind: "cpu",
		};
	}
	return {
		wh: (reading.energyNj + reading.endedCpuMs * perCpuMs) / NJ_PER_WH,
		kind: "measured",
	};
}

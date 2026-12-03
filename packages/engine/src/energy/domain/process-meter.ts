export type ProcessSample = {
	pid: number;
	ppid: number;
	cpuMs: number;
	energyNj: number | null;
};

export type TreeReading = { cpuMs: number; energyNj: number | null };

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

export function growth(
	before: ReadonlyMap<number, ProcessSample>,
	now: readonly ProcessSample[],
): TreeReading {
	let cpuMs = 0;
	let energyNj: number | null = 0;
	for (const sample of now) {
		const earlier = before.get(sample.pid);
		cpuMs += Math.max(sample.cpuMs - (earlier?.cpuMs ?? 0), 0);
		if (energyNj === null || sample.energyNj === null) {
			energyNj = null;
			continue;
		}
		energyNj += Math.max(sample.energyNj - (earlier?.energyNj ?? 0), 0);
	}
	return { cpuMs, energyNj };
}

const NJ_PER_WH = 3.6e12;
const MS_PER_HOUR = 3_600_000;

export function whOf(
	reading: TreeReading,
	wattsPerCore: number,
): { wh: number; kind: MeasuredKind } {
	if (reading.energyNj !== null) {
		return { wh: reading.energyNj / NJ_PER_WH, kind: "measured" };
	}
	return { wh: (reading.cpuMs * wattsPerCore) / MS_PER_HOUR, kind: "cpu" };
}

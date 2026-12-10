import type { LearningScope, LearningState } from "@nightshift/flows";

export type CorrectionNote = {
	id: string;
	file: string;
	scope: LearningScope;
	text: string;
	state: LearningState;
	told: boolean;
	helped: number;
	at: number;
	trialSince: number | null;
};

export type CorrectionPlan = {
	restore: CorrectionNote[];
	fold: CorrectionNote[];
};

const STATE_ORDER: Record<LearningState, number> = {
	accepted: 0,
	trial: 1,
	retired: 2,
};

function related(a: LearningScope, b: LearningScope): boolean {
	if (a.kind === "project" || b.kind === "project") return true;
	return a.flow === b.flow;
}

function firstStays(a: CorrectionNote, b: CorrectionNote): number {
	return (
		Number(b.told) - Number(a.told) ||
		b.helped - a.helped ||
		STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
		b.at - a.at ||
		a.file.localeCompare(b.file) ||
		a.id.localeCompare(b.id)
	);
}

export function planCorrection(
	live: readonly CorrectionNote[],
	retired: readonly CorrectionNote[],
	same: (a: string, b: string) => boolean,
): CorrectionPlan {
	const seen = new Set<string>();
	const notes = [...live, ...retired].filter((note) => {
		const key = `${note.file} ${note.id}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	const group = notes.map((_, at) => at);
	const rootOf = (at: number): number => {
		let root = at;
		while (group[root] !== root) root = group[root] ?? root;
		group[at] = root;
		return root;
	};
	for (const [i, a] of notes.entries()) {
		for (let j = i + 1; j < notes.length; j++) {
			const b = notes[j];
			if (!b || rootOf(i) === rootOf(j) || !related(a.scope, b.scope)) continue;
			if (a.id === b.id || same(a.text, b.text)) group[rootOf(j)] = rootOf(i);
		}
	}
	const clusters = new Map<number, CorrectionNote[]>();
	for (const [at, note] of notes.entries()) {
		const root = rootOf(at);
		clusters.set(root, [...(clusters.get(root) ?? []), note]);
	}
	const plan: CorrectionPlan = { restore: [], fold: [] };
	for (const cluster of clusters.values()) {
		const [stays, ...others] = [...cluster].sort(firstStays);
		if (stays?.state === "retired") plan.restore.push(stays);
		plan.fold.push(...others.filter((note) => !note.told));
	}
	return plan;
}

import type { LearningMode } from "@nightshift/flows";
import type { KnowledgeUseEvent } from "../../../../contract";
import type {
	CompareTrials,
	JudgedRuns,
	JudgeFolder,
	LearnedNotes,
	SpaceKeeper,
} from "../../application/ports";
import type { TrialEffect } from "../../domain/verdict";

export type InMemoryJudgeFolder = JudgeFolder & {
	read(projectId: string, path: string): string | undefined;
	put(projectId: string, path: string, text: string): void;
	backups: Map<string, Map<string, string>>;
};

export function inMemoryJudgeFolder(): InMemoryJudgeFolder {
	const files = new Map<string, string>();
	const key = (projectId: string, path: string) => `${projectId}:${path}`;
	const backups = new Map<string, Map<string, string>>();
	return {
		backups,
		async backup(projectId, dir, name) {
			const start = key(projectId, `${dir}/`);
			const kept = [...files].filter(([at]) => at.startsWith(start));
			if (kept.length === 0) return null;
			const place = `backup:${projectId}:${name}`;
			if (backups.has(place)) throw new Error(`The backup ${name} exists.`);
			backups.set(
				place,
				new Map(
					kept.map(([at, text]) => [at.slice(projectId.length + 1), text]),
				),
			);
			return place;
		},
		read: (projectId, path) => files.get(key(projectId, path)),
		put(projectId, path, text) {
			files.set(key(projectId, path), text);
		},
		text: async (projectId, path) => files.get(key(projectId, path)) ?? null,
		async append(projectId, path, text) {
			const at = key(projectId, path);
			files.set(at, `${files.get(at) ?? ""}${text}`);
		},
		async write(projectId, path, text) {
			files.set(key(projectId, path), text);
		},
		async remove(projectId, path) {
			files.delete(key(projectId, path));
		},
		async paths(projectId, dir) {
			const start = key(projectId, `${dir}/`);
			return [...files.keys()]
				.filter((at) => at.startsWith(start))
				.map((at) => at.slice(projectId.length + 1));
		},
	};
}

type Run = Awaited<ReturnType<ReturnType<JudgedRuns["space"]>["getRun"]>>;
type RecentRun = Awaited<
	ReturnType<ReturnType<JudgedRuns["space"]>["listRuns"]>
>[number];

export type InMemoryJudgedRuns = JudgedRuns & {
	runs: Map<string, Run>;
	recent: RecentRun[];
	noted: { runId: string; use: KnowledgeUseEvent["use"] }[];
};

export function inMemoryJudgedRuns(): InMemoryJudgedRuns {
	const twin: InMemoryJudgedRuns = {
		runs: new Map(),
		recent: [],
		noted: [],
		space: () => ({
			async getRun(runId) {
				const run = twin.runs.get(runId);
				if (!run) throw new Error(`No run ${runId}`);
				return run;
			},
			listRuns: async () => twin.recent,
		}),
		noteKnowledge: async (runId, event) => {
			twin.noted.push({ runId, use: event.use });
		},
	};
	return twin;
}

type Filed = Awaited<ReturnType<LearnedNotes["file"]>>;

export type InMemoryLearnedNotes = LearnedNotes & {
	modes: Map<string, LearningMode>;
	filed: Parameters<LearnedNotes["file"]>[0][];
	proposed: Parameters<LearnedNotes["propose"]>[0][];
	answer: (request: Parameters<LearnedNotes["file"]>[0]) => Promise<Filed>;
	waiting: number;
};

export function inMemoryLearnedNotes(): InMemoryLearnedNotes {
	const twin: InMemoryLearnedNotes = {
		modes: new Map(),
		filed: [],
		proposed: [],
		waiting: 0,
		answer: async ({ notes }) => ({ trial: notes, proposed: [], changes: [] }),
		mode: async ({ projectId }) => twin.modes.get(projectId) ?? "auto",
		async file(request) {
			twin.filed.push(request);
			return twin.answer(request);
		},
		async propose(request) {
			twin.proposed.push(request);
		},
		count: async () => twin.waiting,
	};
	return twin;
}

export type InMemoryCompareTrials = {
	compare: CompareTrials;
	asked: Parameters<CompareTrials>[1][];
	effect: (at: number) => TrialEffect | null;
};

export function inMemoryCompareTrials(): InMemoryCompareTrials {
	const twin: InMemoryCompareTrials = {
		asked: [],
		effect: () => ({
			verdict: "same",
			trends: { finished: "same", unplanned: "same" },
			changedAt: null,
		}),
		compare: async (_actor, request) => {
			twin.asked.push(request);
			return Object.fromEntries(
				request.moments.map((moment) => {
					const effect = twin.effect(moment.at);
					if (!effect) throw new Error("The runs cannot be read.");
					return [moment.id, [{ ...effect, flow: moment.flow }]];
				}),
			);
		},
	};
	return twin;
}

export function inMemorySpaceKeeper() {
	const twin = {
		here: true,
		keeps: async () => twin.here,
	};
	return twin satisfies SpaceKeeper;
}

import type { LearningScope } from "@nightshift/flows";
import type { Actor, NoteChangeReason } from "../../../contract";
import type { Kept } from "../../kept";
import { FACTS_READ } from "../domain/record";
import { DAY_MS } from "../domain/verdict";
import type { LearnedNotes, NoteLog } from "./ports";

export type ReadLearnedPorts = {
	log: NoteLog;
	retired: Kept["listRetiredLearnings"];
	learned: Pick<LearnedNotes, "count">;
	now: () => number;
};

export type ReadLearned = {
	spaceId: string;
	projectId: string;
	days?: number;
};

export type RetiredByRule = {
	id: string;
	text: string;
	scope: LearningScope;
	file: string;
	reason: NoteChangeReason | null;
	at: number;
};

export type Learned = {
	since: number;
	days: number;
	learned: number;
	proved: number;
	restored: number;
	retired: RetiredByRule[];
	waiting: number;
};

const LEARNED_DAYS = 7;

export const readLearned =
	(ports: ReadLearnedPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId, days = LEARNED_DAYS }: ReadLearned,
	): Promise<Learned> => {
		const since = ports.now() - days * DAY_MS;
		const [facts, retired, waiting] = await Promise.all([
			ports.log.facts(projectId, {
				kinds: ["changed"],
				since,
				limit: FACTS_READ,
			}),
			ports.retired(actor, { spaceId, projectId }),
			ports.learned.count({ projectId }),
		]);
		const learned = new Set<string>();
		const proved = new Set<string>();
		const restored = new Set<string>();
		const gone = new Map<string, RetiredByRule>();
		for (const fact of facts) {
			if (fact.kind !== "changed") continue;
			if (fact.change === "trial-started") learned.add(fact.note);
			if (fact.change === "kept") proved.add(fact.note);
			if (fact.change === "restored") restored.add(fact.note);
			if (fact.change !== "retired") continue;
			const now = retired.find(
				(note) => note.id === fact.note && note.file === fact.file,
			);
			if (!now) continue;
			gone.set(`${fact.file} ${fact.note}`, {
				id: fact.note,
				text: now.text,
				scope: now.scope,
				file: fact.file,
				reason: fact.reason,
				at: fact.at,
			});
		}
		return {
			since,
			days,
			learned: learned.size,
			proved: proved.size,
			restored: restored.size,
			retired: [...gone.values()].sort((a, b) => b.at - a.at),
			waiting,
		};
	};

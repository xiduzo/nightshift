import type { AskedQuestion } from "./use";

export type ReviewTaskOf<Sync, Learning, File> =
	| { kind: "source"; id: string; node: null; sync: Sync }
	| { kind: "learning"; id: string; node: string; learning: Learning }
	| { kind: "question"; id: string; node: string; question: AskedQuestion }
	| { kind: "unused"; id: string; node: null; files: File[] };

export type MapNodes = {
	learning(id: string): string;
	question(query: string): string;
};

export function reviewTasks<
	Sync extends { flow: string; health: string | null },
	Learning extends { id: string },
	File,
>(
	input: {
		syncs: readonly Sync[];
		learnings: readonly Learning[];
		asked: readonly AskedQuestion[];
		unused: readonly File[];
	},
	nodes: MapNodes,
): ReviewTaskOf<Sync, Learning, File>[] {
	const tasks: ReviewTaskOf<Sync, Learning, File>[] = [];
	for (const sync of input.syncs) {
		if (sync.health) {
			tasks.push({
				kind: "source",
				id: `source:${sync.flow}`,
				node: null,
				sync,
			});
		}
	}
	for (const learning of input.learnings) {
		tasks.push({
			kind: "learning",
			id: `learning:${learning.id}`,
			node: nodes.learning(learning.id),
			learning,
		});
	}
	for (const question of input.asked) {
		if (question.hits.length === 0) {
			tasks.push({
				kind: "question",
				id: `question:${question.query}`,
				node: nodes.question(question.query),
				question,
			});
		}
	}
	if (input.unused.length > 0) {
		tasks.push({
			kind: "unused",
			id: `unused:${input.unused.length}`,
			node: null,
			files: [...input.unused],
		});
	}
	return tasks;
}

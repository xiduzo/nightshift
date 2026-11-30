import type { ApiOutputs } from "../api";

export type ReviewTask = ApiOutputs["knowledge"]["review"][number];

export function arrangeTasks<T extends { id: string }>(
	tasks: readonly T[],
	state: {
		gone: ReadonlySet<string>;
		later: readonly string[];
		forward: string | null;
	},
): T[] {
	const left = tasks.filter((task) => !state.gone.has(task.id));
	const waiting = [
		...left.filter((task) => !state.later.includes(task.id)),
		...state.later.flatMap((id) => left.filter((task) => task.id === id)),
	];
	return [
		...waiting.filter((task) => task.id === state.forward),
		...waiting.filter((task) => task.id !== state.forward),
	];
}

export function taskLine(task: ReviewTask): string {
	switch (task.kind) {
		case "source":
			return `Check ${task.sync.flow}`;
		case "learning":
			return task.learning.notes[0] ?? "A learning";
		case "question":
			return `Agents found nothing for "${task.question.query}"`;
		case "unused":
			return `${task.files.length} ${task.files.length === 1 ? "file" : "files"} that no run used`;
	}
}

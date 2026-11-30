import type { ReviewTask, WaitingLearning } from "@nightshift/client";

export type ShownCloseNote = {
	key: string;
	label: string;
	note: string;
	taskId: string | null;
};

export function closeNotesShown(
	learning: Pick<WaitingLearning, "id" | "notes" | "nearTo">,
	queue: readonly ReviewTask[],
): ShownCloseNote[][] {
	return learning.notes.map((_, index) =>
		(learning.nearTo?.[index] ?? []).flatMap((near): ShownCloseNote[] => {
			const key = `${near.kept ? "kept" : "waits"}:${near.id}:${near.note}`;
			const { note } = near;
			if (near.kept) {
				return [{ key, label: "Close to a kept note", note, taskId: null }];
			}
			if (near.id === learning.id) {
				return [{ key, label: "Close to a note here", note, taskId: null }];
			}
			const task = queue.find(
				(other) => other.kind === "learning" && other.learning.id === near.id,
			);
			return task
				? [
						{
							key,
							label: "Close to a note that also waits",
							note,
							taskId: task.id,
						},
					]
				: [];
		}),
	);
}

export function closeNotesTitle(notes: number): string {
	return notes === 1
		? "1 note is close to another"
		: `${notes} notes are close to others`;
}

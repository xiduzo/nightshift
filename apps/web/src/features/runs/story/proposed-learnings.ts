import { learningNotes } from "@nightshift/flows";
import type { TranscriptItem } from "../transcript";

export const LEARNINGS_TITLE = "Proposes to learn this about the project";

export const LEARNINGS_NEXT =
	"You keep or delete it in Review learnings. Agents read what you keep in later runs.";

export function stepLearnings(items: readonly TranscriptItem[]): string[] {
	return items.flatMap((item) =>
		item.kind === "report" ? learningNotes(item.learnings ?? []) : [],
	);
}

import { learningNotes } from "@nightshift/flows";
import type { TranscriptItem } from "../transcript";

export const LEARNINGS_TITLE = "Proposes to learn this about the project";

export const LEARNINGS_NEXT =
	"Night Shift tries it in the next runs, or asks you first on the Knowledge page.";

export function stepLearnings(items: readonly TranscriptItem[]): string[] {
	return items.flatMap((item) =>
		item.kind === "report" ? learningNotes(item.learnings ?? []) : [],
	);
}

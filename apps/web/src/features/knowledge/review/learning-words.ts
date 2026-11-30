import {
	askWords,
	canKeep,
	learningAsks,
	type NoteAsk,
	type NoteScope,
	scopeGoneWords,
	type WaitingLearning,
} from "@nightshift/client";
import type { ProjectFlowMap } from "@nightshift/flows";

const count = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

function listed(parts: readonly string[]): string {
	return parts.length < 2
		? parts.join("")
		: `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export type KeepWords = {
	keep: string;
	other: string;
	summary: string | null;
	blocked: string | null;
	kept: string;
	deleted: string;
};

export function keepWords(asks: readonly NoteAsk[]): KeepWords {
	const of = (kind: NoteAsk["kind"]) =>
		asks.filter((ask) => ask.kind === kind).length;
	const added = of("new");
	const replaced = of("replaces");
	const retired = of("retires");
	const changes = replaced + retired + of("gone");
	const plain: KeepWords = {
		keep: "Keep",
		other: "Delete",
		summary: null,
		blocked: null,
		kept: "Kept. Agents read it in later runs.",
		deleted: "Deleted. Agents do not read it.",
	};
	if (changes === 0) return plain;
	const deleted = "Deleted. The notes you kept stay as they are.";
	if (of("gone") > 0) {
		return {
			...plain,
			deleted,
			blocked:
				"A note that these notes change is no longer there. Delete them, or check each note on the Knowledge page.",
		};
	}
	const [only] = asks;
	const one = asks.length === 1 && only ? askWords(only) : null;
	if (one?.keep) {
		return {
			...plain,
			keep: one.keep,
			other: one.other,
			kept:
				only?.kind === "retires"
					? "Retired. Agents no longer get the note."
					: "Replaced. Agents get the new note.",
			deleted,
		};
	}
	const parts = [
		added > 0 ? `adds ${count(added, "note", "notes")}` : null,
		replaced > 0
			? `replaces ${count(replaced, "kept note", "kept notes")}`
			: null,
		retired > 0 ? `retires ${count(retired, "kept note", "kept notes")}` : null,
	].filter((part) => part !== null);
	return {
		...plain,
		summary: `Keep ${listed(parts)}. Delete changes no note you kept.`,
		kept: "Kept. Agents get the notes as they are now.",
		deleted,
	};
}

export type LearningKeep = {
	asks: NoteAsk[];
	words: KeepWords;
	hasPlace: boolean;
	placeGone: string | null;
	mayKeep: boolean;
};

export function learningKeep(
	learning: Pick<WaitingLearning, "notes" | "scopes" | "changes">,
	flows: ProjectFlowMap | undefined,
	chosen: NoteScope | null,
): LearningKeep {
	const asks = learningAsks(learning);
	const words = keepWords(asks);
	const placed = asks.flatMap((ask, index) =>
		ask.kind === "retires" ? [] : [learning.scopes[index] ?? null],
	);
	const placeGone =
		placed
			.map((scope) => scope && scopeGoneWords(scope, flows))
			.find((gone) => gone != null) ?? null;
	return {
		asks,
		words,
		hasPlace: placed.length > 0,
		placeGone,
		mayKeep:
			canKeep(learning) &&
			words.blocked === null &&
			(chosen !== null || placeGone === null),
	};
}

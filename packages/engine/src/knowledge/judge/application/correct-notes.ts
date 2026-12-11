import { type LearningState, NIGHT_SHIFT_NAME } from "@nightshift/flows";
import { iso } from "@nightshift/time";
import {
	type KnowledgeNoteChanged,
	type KnowledgeTidied,
	type KnowledgeUseEvent,
	NIGHT_SHIFT,
} from "../../../contract";
import {
	DOUBT_WORDS,
	type Kept,
	moveKept,
	NOTE_DOUBT_MS,
	noteDoubt,
	noteRefusal,
	noteWords,
	restoreRetired,
	retiredWithoutCause,
	retireKept,
	SAME_NOTE_WORDS,
	type ScopeFlows,
	sameWords,
	scopeExists,
} from "../../kept";
import type { KnowledgeReconciler } from "../../sync";
import { type CorrectionNote, planCorrection } from "../domain/correction";
import {
	type FolderNote,
	folderNotes,
	pathAfter,
} from "../domain/folder-notes";
import { FACTS_READ, lastChanges, noteRecords } from "../domain/record";
import type {
	JudgedRuns,
	JudgeFolder,
	LearnedNotes,
	NoteLog,
	SpaceKeeper,
} from "./ports";

export type CorrectNotesPorts = {
	runs: JudgedRuns;
	learned: Pick<LearnedNotes, "mode">;
	folder: JudgeFolder;
	log: NoteLog;
	keeper: SpaceKeeper;
	uses: Kept["noteUses"];
	flows: ScopeFlows;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type CorrectNotes = { spaceId: string; runId: string };

export type CorrectedNotes = {
	before: Record<LearningState, number>;
	after: Record<LearningState, number>;
	restoredKept: number;
	restoredOnTrial: number;
	foldedLive: number;
	foldedRetired: number;
	exactCopies: number;
	left: {
		scopeGone: number;
		rightlyRetired: number;
		notLasting: number;
		retiredForCause: number;
	};
	backup: string | null;
};

const MAX_NOTE_USES = 5_000;
const STATES: readonly LearningState[] = ["accepted", "trial", "retired"];

export const correctNotes =
	(ports: CorrectNotesPorts) =>
	async ({ spaceId, runId }: CorrectNotes): Promise<CorrectedNotes | null> => {
		const run = await ports.runs.space(spaceId, NIGHT_SHIFT).getRun(runId);
		if (run.endedAt === null || run.test !== undefined) return null;
		const { projectId } = run;
		if ((await ports.learned.mode({ projectId })) !== "auto") return null;
		if (!(await ports.keeper.keeps(spaceId))) return null;
		const tidies = await ports.log.facts(projectId, {
			kinds: ["tidied"],
			limit: FACTS_READ,
		});
		if (tidies.some((fact) => fact.kind === "tidied" && fact.corrected)) {
			return null;
		}
		const facts = await ports.log.facts(projectId, {
			kinds: ["changed", "judged"],
			limit: FACTS_READ,
		});
		const now = ports.now();
		const log = (use: KnowledgeUseEvent["use"]) =>
			ports.runs
				.noteKnowledge(runId, { type: "knowledge", projectId, use })
				.catch((error: unknown) => {
					console.warn("A change of a note was not logged:", error);
				});
		const files = {
			paths: (dir: string) => ports.folder.paths(projectId, dir),
			text: (path: string) => ports.folder.text(projectId, path),
			append: (path: string, text: string) =>
				ports.folder.append(projectId, path, text),
			write: (path: string, text: string) =>
				ports.folder.write(projectId, path, text),
			remove: (path: string) => ports.folder.remove(projectId, path),
		};
		const count = async () => {
			const counts = { accepted: 0, trial: 0, retired: 0 };
			for (const state of STATES) {
				counts[state] = (await folderNotes(files, state)).length;
			}
			return counts;
		};

		const done: CorrectedNotes = {
			before: { accepted: 0, trial: 0, retired: 0 },
			after: { accepted: 0, trial: 0, retired: 0 },
			restoredKept: 0,
			restoredOnTrial: 0,
			foldedLive: 0,
			foldedRetired: 0,
			exactCopies: 0,
			left: {
				scopeGone: 0,
				rightlyRetired: 0,
				notLasting: 0,
				retiredForCause: 0,
			},
			backup: null,
		};
		const changes: KnowledgeNoteChanged[] = [];
		const hold = await ports.holds.startStep(projectId);
		try {
			const [accepted, trial, retired] = await Promise.all(
				STATES.map((state) => folderNotes(files, state)),
			);
			done.before = {
				accepted: accepted?.length ?? 0,
				trial: trial?.length ?? 0,
				retired: retired?.length ?? 0,
			};
			const last = lastChanges(facts);
			const records = noteRecords(facts);
			const trialStarts = new Map<string, number>();
			for (const fact of facts) {
				if (fact.kind !== "changed" || fact.change !== "trial-started")
					continue;
				trialStarts.set(
					fact.note,
					Math.min(trialStarts.get(fact.note) ?? fact.at, fact.at),
				);
			}
			const retiredAt = (note: FolderNote) => {
				const change = last.get(note.id);
				return change?.change === "retired"
					? change.at
					: (note.note.retired?.at ?? now);
			};
			const leftOut = (retired ?? []).filter(
				({ note, origin }) =>
					origin === "learned" &&
					note.retired?.by === NIGHT_SHIFT_NAME &&
					note.retired.reason === DOUBT_WORDS["left-out"],
			);
			const forCause = (retired ?? []).filter(
				({ note }) => !retiredWithoutCause(note.retired?.reason ?? null),
			);
			const wordsOf = new Map<string, ReturnType<typeof noteWords>>();
			const words = (text: string) => {
				const made = wordsOf.get(text) ?? noteWords(text);
				wordsOf.set(text, made);
				return made;
			};
			const same = (a: string, b: string) => sameWords(words(a), words(b));
			const [flows, uses] =
				leftOut.length === 0
					? [{}, []]
					: await Promise.all([
							ports.flows.flows(projectId),
							ports.uses(projectId, {
								since: Math.min(...leftOut.map(retiredAt)) - NOTE_DOUBT_MS,
								limit: MAX_NOTE_USES,
							}),
						]);
			const candidates = leftOut.filter((each) => {
				if (!scopeExists(each.scope, flows)) {
					done.left.scopeGone++;
					return false;
				}
				const doubt = noteDoubt(
					{ id: each.id, scope: each.scope, keptAt: each.note.at ?? 0 },
					{ exists: true, uses, now: retiredAt(each) },
				);
				if (doubt === "left-out") {
					done.left.rightlyRetired++;
					return false;
				}
				const proved = (records.get(each.id)?.helped ?? 0) > 0;
				if (!proved && noteRefusal(each.note.text) !== null) {
					done.left.notLasting++;
					return false;
				}
				const cause = forCause.some(
					(other) =>
						(other.scope.kind === "project" ||
							(each.scope.kind !== "project" &&
								other.scope.flow === each.scope.flow)) &&
						(other.id === each.id || same(other.note.text, each.note.text)),
				);
				if (cause) done.left.retiredForCause++;
				return !cause;
			});
			const planned =
				(state: LearningState) =>
				(each: FolderNote): CorrectionNote => ({
					id: each.id,
					file: each.file,
					scope: each.scope,
					text: each.note.text,
					state,
					told: each.origin === "told",
					helped: records.get(each.id)?.helped ?? 0,
					at: each.note.at ?? each.note.trialSince ?? 0,
					trialSince:
						state === "retired" &&
						each.note.how === "kept" &&
						each.note.by === NIGHT_SHIFT_NAME
							? (trialStarts.get(each.id) ?? each.note.at ?? retiredAt(each))
							: null,
				});
			const plan = planCorrection(
				[
					...(accepted ?? []).map(planned("accepted")),
					...(trial ?? []).map(planned("trial")),
				],
				candidates.map(planned("retired")),
				same,
			);
			const moved = new Set(
				[...plan.restore, ...plan.fold].map(({ file, id }) => `${file} ${id}`),
			);
			const seen = new Set<string>();
			const twice = [...(accepted ?? []), ...(trial ?? [])].filter(
				({ file, id }) => {
					const key = `${file} ${id}`;
					const again = seen.has(key);
					seen.add(key);
					return again && !moved.has(key);
				},
			);
			if (plan.restore.length + plan.fold.length + twice.length > 0) {
				done.backup = await ports.folder.backup(
					projectId,
					"learnings",
					`notes-corrected-${iso(now).replace(/[:.]/g, "-")}`,
				);
			}
			for (const note of plan.restore) {
				const onTrial = note.trialSince !== null;
				const restored = await restoreRetired(
					files,
					note,
					note.trialSince === null ? undefined : { since: note.trialSince },
				);
				if (!restored) continue;
				if (onTrial) done.restoredOnTrial++;
				else done.restoredKept++;
				changes.push({
					kind: "changed",
					note: note.id,
					change: "restored",
					scope: note.scope,
					file: pathAfter(note.file, "retired", onTrial ? "trial" : "accepted"),
					reason: "rule-corrected",
				});
			}
			for (const note of plan.fold) {
				const folded = await retireKept(files, note, {
					by: NIGHT_SHIFT_NAME,
					at: now,
					replaced: false,
					reason: SAME_NOTE_WORDS,
				});
				if (!folded) continue;
				if (note.state === "retired") done.foldedRetired++;
				else done.foldedLive++;
				changes.push({
					kind: "changed",
					note: note.id,
					change: "retired",
					scope: note.scope,
					file:
						note.state === "retired"
							? note.file
							: pathAfter(note.file, note.state, "retired"),
					reason: "same-note",
				});
			}
			for (const note of twice) await moveKept(files, note, note.file);
			done.after = await count();
			const sum = (counts: Record<LearningState, number>) =>
				counts.accepted + counts.trial + counts.retired;
			done.exactCopies = sum(done.before) - sum(done.after);
		} finally {
			await hold.done();
		}
		for (const change of changes) await log(change);
		const tidied: KnowledgeTidied = {
			kind: "tidied",
			first: false,
			retired: 0,
			tried: 0,
			waits: 0,
			restored: done.restoredKept + done.restoredOnTrial,
			folded: done.foldedLive + done.foldedRetired,
		};
		await log(tidied);
		const states = (counts: Record<LearningState, number>) =>
			`${counts.accepted} kept, ${counts.trial} on trial, ${counts.retired} retired`;
		console.info(
			`[knowledge] corrected the notes of the project ${projectId} that an earlier rule retired after one day. Before: ${states(done.before)}. Restored ${done.restoredKept} as kept and ${done.restoredOnTrial} on trial. Folded ${done.foldedLive} live notes and ${done.foldedRetired} retired notes that say what another note says. ${done.exactCopies} more copies of a note in its own file are gone. Left retired: ${done.left.scopeGone} whose flow or step is gone, ${done.left.rightlyRetired} that no step got for 30 days, ${done.left.notLasting} that are no lasting rule, ${done.left.retiredForCause} that say what a note retired for a cause says. After: ${states(done.after)}. Each note is still there. The copy of the notes from before: ${done.backup ?? "none, nothing changed"}`,
		);
		return done;
	};

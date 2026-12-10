import {
	PROPOSED_LEARNINGS_DIR,
	type ProposedNote,
	parseLearningNotes,
	proposedLearningAt,
	withoutNote,
} from "@nightshift/flows";
import {
	type KnowledgeTidied,
	type KnowledgeUseEvent,
	NIGHT_SHIFT,
} from "../../../contract";
import { DOUBT_WORDS, type Kept, type ScopeFlows } from "../../kept";
import type { KnowledgeReconciler } from "../../sync";
import { folderNotes, pathAfter } from "../domain/folder-notes";
import {
	FACTS_READ,
	lastChanges,
	RECORD_DAYS,
	restoredByPerson,
	restoredSince,
} from "../domain/record";
import { DAY_MS } from "../domain/verdict";
import type {
	JudgedRuns,
	JudgeFolder,
	LearnedNotes,
	NoteLog,
	SpaceKeeper,
} from "./ports";

export type TidyNotesPorts = {
	runs: JudgedRuns;
	learned: Pick<LearnedNotes, "mode" | "file">;
	folder: JudgeFolder;
	log: NoteLog;
	keeper: SpaceKeeper;
	kept: Kept["listKeptLearnings"];
	retire: Kept["retireNoteByRule"];
	flows: ScopeFlows;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type TidyNotes = { spaceId: string; runId: string };

export const tidyNotes =
	(ports: TidyNotesPorts) =>
	async ({ spaceId, runId }: TidyNotes): Promise<KnowledgeTidied | null> => {
		const run = await ports.runs.space(spaceId, NIGHT_SHIFT).getRun(runId);
		if (run.endedAt === null || run.test !== undefined) return null;
		const { projectId } = run;
		if ((await ports.learned.mode({ projectId })) !== "auto") return null;
		if (!(await ports.keeper.keeps(spaceId))) return null;
		const now = ports.now();
		const facts = await ports.log.facts(projectId, {
			kinds: ["tidied", "changed"],
			limit: FACTS_READ,
		});
		const tidied = facts.filter(
			(fact) => fact.kind === "tidied" && !fact.corrected,
		);
		if (tidied.some((fact) => now - fact.at < DAY_MS)) return null;

		const log = (use: KnowledgeUseEvent["use"]) =>
			ports.runs
				.noteKnowledge(runId, { type: "knowledge", projectId, use })
				.catch((error: unknown) => {
					console.warn("A change of a note was not logged:", error);
				});
		const done: KnowledgeTidied = {
			kind: "tidied",
			first: tidied.length === 0,
			retired: 0,
			tried: 0,
			waits: 0,
		};

		const hold = await ports.holds.startStep(projectId);
		try {
			const files = {
				paths: (dir: string) => ports.folder.paths(projectId, dir),
				text: (path: string) => ports.folder.text(projectId, path),
			};
			const kept = new Set(
				(await folderNotes(files, "accepted")).map((note) => note.id),
			);
			for (const path of (await files.paths(PROPOSED_LEARNINGS_DIR)).sort()) {
				const step = proposedLearningAt(path);
				const text = step && (await files.text(path));
				if (!step || !text) continue;
				const routed = parseLearningNotes(text).flatMap((note, index) =>
					note.waits === null && (!note.change || kept.has(note.change.id))
						? [{ index, note }]
						: [],
				);
				if (routed.length === 0) continue;
				const { runId: from, stepId } = step;
				const filed = await ports.learned.file({
					projectId,
					step: { runId: from, ...(stepId !== null ? { stepId } : {}) },
					notes: routed.map(
						({ note }): ProposedNote => ({
							text: note.text,
							...(note.scope.kind === "project" ? {} : { scope: note.scope }),
							...(note.change ? { change: note.change } : {}),
						}),
					),
					by: stepId === null ? "run" : "agents",
					readOutside: false,
				});
				let rest = (await files.text(path)) ?? text;
				let left = 0;
				for (const { index } of routed.reverse()) {
					const without = withoutNote(rest, index);
					if (!without) continue;
					rest = without.text;
					left = without.notes;
				}
				await (left === 0
					? ports.folder.remove(projectId, path)
					: ports.folder.write(projectId, path, rest));
				done.tried += filed.trial.length;
				done.waits += filed.proposed.length;
				for (const use of filed.changes) await log(use);
			}
		} finally {
			await hold.done();
		}

		const last = lastChanges(facts);
		const hasFlows = Object.keys(await ports.flows.flows(projectId)).length > 0;
		for (const note of await ports.kept(NIGHT_SHIFT, { spaceId, projectId })) {
			if (note.doubt === null || note.origin !== "learned") continue;
			if (note.doubt === "stranded" && !hasFlows) continue;
			if (restoredByPerson(last, note.id)) continue;
			if (restoredSince(last, note.id, now - RECORD_DAYS * DAY_MS)) continue;
			try {
				await ports.retire({
					projectId,
					note: { file: note.file, id: note.id },
					reason: DOUBT_WORDS[note.doubt],
				});
			} catch (error) {
				console.warn("A note with a doubt was not retired:", error);
				continue;
			}
			done.retired++;
			await log({
				kind: "changed",
				note: note.id,
				change: "retired",
				scope: note.scope,
				file: pathAfter(note.file, "accepted", "retired"),
				reason: note.doubt,
			});
		}
		await log(done);
		if (done.first) {
			console.info(
				`[knowledge] the project ${projectId} learns by itself from now on: ${done.retired} kept notes with a doubt are retired, ${done.tried} notes that waited are on trial, ${done.waits} still wait for a person.`,
			);
		}
		return done;
	};

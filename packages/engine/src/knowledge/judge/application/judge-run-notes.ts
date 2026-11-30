import { PROPOSED_LEARNINGS_DIR, parseLearningNotes } from "@nightshift/flows";
import { type KnowledgeNoteChanged, NIGHT_SHIFT } from "../../../contract";
import type { Kept } from "../../kept";
import type { KnowledgeReconciler } from "../../sync";
import {
	type FolderNote,
	folderNotes,
	type NoteReads,
	pathAfter,
} from "../domain/folder-notes";
import {
	FACTS_READ,
	lastChanges,
	type NoteFact,
	restoredByPerson,
	wrongRuns,
} from "../domain/record";
import {
	DAY_MS,
	judgeTrial,
	KEPT_WRONG_DAYS,
	RETIRE_WORDS,
	TOLD_WRONG_WORDS,
	TRIAL_DAYS,
	type TrialEffect,
	type TrialVerdict,
	WRONG_RUNS,
} from "../domain/verdict";
import type {
	CompareTrials,
	JudgedRuns,
	JudgeFolder,
	LearnedNotes,
	NoteLog,
} from "./ports";

export type JudgeRunNotesPorts = {
	runs: JudgedRuns;
	learned: Pick<LearnedNotes, "mode" | "propose">;
	folder: Pick<JudgeFolder, "paths" | "text">;
	log: NoteLog;
	compare: CompareTrials;
	keep: Kept["keepTrialNote"];
	retire: Kept["retireNoteByRule"];
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type JudgeRunNotes = { spaceId: string; runId: string };

export type JudgedRunNotes = { changes: KnowledgeNoteChanged[] };

const RUNS_READ = 200;

const NOTHING: JudgedRunNotes = { changes: [] };

export const judgeRunNotes =
	(ports: JudgeRunNotesPorts) =>
	async ({ spaceId, runId }: JudgeRunNotes): Promise<JudgedRunNotes> => {
		const space = ports.runs.space(spaceId, NIGHT_SHIFT);
		const run = await space.getRun(runId);
		if (run.endedAt === null || run.test !== undefined) return NOTHING;
		const { projectId, flowName } = run;
		if ((await ports.learned.mode({ projectId })) !== "auto") return NOTHING;
		const files: NoteReads = {
			paths: (dir) => ports.folder.paths(projectId, dir),
			text: (path) => ports.folder.text(projectId, path),
		};
		const now = ports.now();
		const facts = await ports.log.facts(projectId, {
			kinds: ["given", "judged", "changed"],
			limit: FACTS_READ,
		});
		const changes: KnowledgeNoteChanged[] = [];
		const log = async (change: Omit<KnowledgeNoteChanged, "kind">) => {
			const use: KnowledgeNoteChanged = { kind: "changed", ...change };
			changes.push(use);
			await ports.runs
				.noteKnowledge(runId, { type: "knowledge", projectId, use })
				.catch((error: unknown) => {
					console.warn("A change of a note was not logged:", error);
				});
		};
		const tried = (work: () => Promise<void>) =>
			work().catch((error: unknown) => {
				console.warn("A note was not judged:", error);
			});

		const onTrial =
			flowName === null
				? []
				: (await folderNotes(files, "trial")).filter(
						({ scope }) => scope.kind !== "project" && scope.flow === flowName,
					);
		if (flowName !== null && onTrial.length > 0) {
			const started = new Map(
				(await space.listRuns({ projectId, limit: RUNS_READ }))
					.filter(
						(each) =>
							each.flowName === flowName &&
							each.endedAt !== null &&
							each.test === undefined,
					)
					.map((each) => [each.id, each.createdAt]),
			);
			const kept = await folderNotes(files, "accepted");
			for (const note of onTrial) {
				await tried(async () => {
					const verdict = await verdictOf(ports, note, {
						spaceId,
						projectId,
						flowName,
						started,
						facts,
						now,
					});
					if (verdict.verdict === "keep") {
						const { replaced } = await ports.keep({ projectId, note });
						await log({
							note: note.id,
							change: "kept",
							scope: note.scope,
							file: pathAfter(note.file, "trial", "accepted"),
							reason: verdict.reason,
						});
						for (const old of replaced) {
							await log({
								note: old.id,
								change: "retired",
								scope:
									kept.find((each) => each.file === old.file)?.scope ??
									note.scope,
								file: pathAfter(old.file, "accepted", "retired"),
								reason: "replaced",
							});
						}
					}
					if (verdict.verdict === "retire") {
						await ports.retire({
							projectId,
							note,
							reason: RETIRE_WORDS[verdict.reason],
						});
						await log({
							note: note.id,
							change: "retired",
							scope: note.scope,
							file: pathAfter(note.file, "trial", "retired"),
							reason: verdict.reason,
						});
					}
				});
			}
		}

		const since = now - KEPT_WRONG_DAYS * DAY_MS;
		const reported = new Set(
			facts.flatMap((fact) =>
				fact.kind === "judged" && fact.at >= since ? fact.wrong : [],
			),
		);
		if (reported.size === 0) return { changes };
		const last = lastChanges(facts);
		const waiting = await waitingRetires(files);
		for (const note of await folderNotes(files, "accepted")) {
			if (!reported.has(note.id)) continue;
			if (wrongRuns(facts, note.id, since) < WRONG_RUNS) continue;
			if (restoredByPerson(last, note.id)) continue;
			await tried(async () => {
				if (note.origin === "learned") {
					await ports.retire({
						projectId,
						note,
						reason: RETIRE_WORDS["wrong-reports"],
					});
					await log({
						note: note.id,
						change: "retired",
						scope: note.scope,
						file: pathAfter(note.file, "accepted", "retired"),
						reason: "wrong-reports",
					});
					return;
				}
				const asked = last.get(note.id);
				if (waiting.has(note.id)) return;
				if (asked?.change === "waits" && asked.at >= since) return;
				const hold = await ports.holds.startStep(projectId);
				try {
					await ports.learned.propose({
						projectId,
						step: { runId },
						notes: [
							{
								text: TOLD_WRONG_WORDS,
								...(note.scope.kind === "project" ? {} : { scope: note.scope }),
								change: { kind: "retires", id: note.id },
								waits: "told-note",
							},
						],
						by: "run",
					});
				} finally {
					await hold.done();
				}
				await log({
					note: note.id,
					change: "waits",
					scope: note.scope,
					file: note.file,
					reason: "wrong-reports",
				});
			});
		}
		return { changes };
	};

async function waitingRetires(files: NoteReads): Promise<Set<string>> {
	const ids = new Set<string>();
	for (const path of await files.paths(PROPOSED_LEARNINGS_DIR)) {
		const text = await files.text(path);
		for (const note of text === null ? [] : parseLearningNotes(text)) {
			if (note.change?.kind === "retires") ids.add(note.change.id);
		}
	}
	return ids;
}

async function verdictOf(
	ports: Pick<JudgeRunNotesPorts, "compare">,
	note: FolderNote,
	read: {
		spaceId: string;
		projectId: string;
		flowName: string;
		started: ReadonlyMap<string, number>;
		facts: readonly NoteFact[];
		now: number;
	},
): Promise<TrialVerdict> {
	const { spaceId, projectId, flowName, started, facts, now } = read;
	const trialSince = note.note.trialSince ?? now - TRIAL_DAYS * DAY_MS;
	const runsThatGot = [
		...new Set(
			facts.flatMap((fact) =>
				fact.kind === "given" &&
				fact.runId !== null &&
				fact.notes.includes(note.id)
					? [fact.runId]
					: [],
			),
		),
	]
		.flatMap((id) => {
			const at = started.get(id);
			return at === undefined ? [] : [at];
		})
		.sort((a, b) => a - b);
	let since = trialSince;
	for (let round = 0; ; round++) {
		const got = runsThatGot.filter((at) => at >= since);
		const first = got[0];
		const effect: TrialEffect | null =
			first === undefined
				? null
				: await ports
						.compare(NIGHT_SHIFT, {
							spaceId,
							projectId,
							moments: [
								{
									id: note.id,
									text: note.note.text,
									flow: flowName,
									at: first,
								},
							],
						})
						.then(
							(effects) =>
								effects[note.id]?.find((each) => each.flow === flowName) ??
								null,
							() => null,
						);
		const verdict = judgeTrial({
			now,
			since,
			got,
			wrongRuns: wrongRuns(facts, note.id, trialSince),
			effect,
		});
		if (verdict.verdict !== "restart") return verdict;
		if (round > 0) return { verdict: "wait" };
		since = verdict.from;
	}
}

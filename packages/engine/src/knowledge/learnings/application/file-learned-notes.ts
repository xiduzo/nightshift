import {
	acceptedLearningDir,
	formatLearnings,
	type LearningMode,
	learningNotes,
	learningPathIn,
	learningPreface,
	type NoteOrigin,
	noteOrigin,
	PROJECT_SCOPE,
	type ProposedNote,
	parseLearnings,
	proposedLearningFileName,
	trialNote,
} from "@nightshift/flows";
import {
	type KnowledgeNoteChanged,
	type KnowledgeUseEvent,
	noteId,
} from "../../../contract";
import { type FiledNote, filedNotes, noteRefusal } from "../../kept";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import type { ListedReads } from "../domain/proposed";
import { routeNote } from "../domain/route";
import type { LearningStep } from "../domain/waiting";
import type { LearningFolder } from "./ports";
import type { ProposeLearnings } from "./propose-learnings";

export type FileLearnedNotesPorts = {
	folder: Pick<LearningFolder, "text" | "append">;
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
	mode(request: { projectId: string }): Promise<LearningMode>;
	propose(request: ProposeLearnings): Promise<void>;
	closeTo?(
		projectId: string,
		text: string,
		among: readonly { id: string; text: string }[],
	): Promise<{ id: string } | null>;
	now: () => number;
};

export type FileLearnedNotes = {
	projectId: string;
	step: LearningStep;
	notes: readonly ProposedNote[];
	by: "agents" | "run";
	readOutside: boolean;
};

export type FiledLearnedNotes = {
	trial: ProposedNote[];
	proposed: ProposedNote[];
	changes: KnowledgeUseEvent["use"][];
};

function inScopeOf(scope: FiledNote["scope"], of: FiledNote["scope"]): boolean {
	if (scope.kind === "project") return true;
	return of.kind !== "project" && scope.flow === of.flow;
}

export const fileLearnedNotes =
	(ports: FileLearnedNotesPorts) =>
	async ({
		projectId,
		step,
		notes,
		by,
		readOutside,
	}: FileLearnedNotes): Promise<FiledLearnedNotes> => {
		const filed: FiledLearnedNotes = { trial: [], proposed: [], changes: [] };
		if (notes.length === 0) return filed;
		const mode = await ports.mode({ projectId });
		if (mode === "off") return filed;
		const compares = mode === "auto" && by === "agents" && ports.closeTo;
		const known: FiledNote[] =
			mode === "auto" && (compares || notes.some((note) => note.change))
				? [
						...(await filedNotes(ports, projectId, "accepted")),
						...(compares ? await filedNotes(ports, projectId, "trial") : []),
					]
				: [];
		const origins = new Map<string, NoteOrigin>();
		for (const kept of known) {
			if (learningPathIn(kept.file, "accepted", "trial") === null) continue;
			const id = noteId(kept.note.text);
			const origin = noteOrigin(kept.note, kept.file);
			if (origins.get(id) !== "told") origins.set(id, origin);
		}
		const wrong = new Set<string>();
		const name = proposedLearningFileName(step);
		for (const note of notes) {
			const scope = note.scope ?? PROJECT_SCOPE;
			const [words] = learningNotes([note.text]);
			if (words === undefined) continue;
			const refusal =
				note.change?.kind === "retires" ? null : noteRefusal(words);
			if (refusal !== null) {
				filed.changes.push(changed(words, "refused", scope, "", refusal));
				continue;
			}
			if (compares && !note.change) {
				const inScope = known.filter((each) => inScopeOf(each.scope, scope));
				const same = inScope.find(
					(each) => noteId(each.note.text) === noteId(words),
				);
				const found = same
					? null
					: await compares(
							projectId,
							words,
							inScope.map((each, at) => ({
								id: String(at),
								text: each.note.text,
							})),
						).catch(() => null);
				const close = same ?? (found ? inScope[Number(found.id)] : undefined);
				if (close) {
					filed.changes.push(
						changed(close.note.text, "seen-again", close.scope, close.file),
					);
					continue;
				}
			}
			const target = note.change ? (origins.get(note.change.id) ?? null) : null;
			const route = routeNote(
				{ scope, change: note.change ?? null },
				{ mode, readOutside, target },
			);
			if (route.to === "nowhere") continue;
			if (route.to === "wrong") {
				wrong.add(route.id);
				continue;
			}
			const gone = route.to === "trial" && note.change && target === null;
			if (route.to === "proposed" || gone) {
				filed.proposed.push(
					route.to === "proposed" && route.waits
						? { ...note, waits: route.waits }
						: note,
				);
				continue;
			}
			const path = learningPathIn(
				`${acceptedLearningDir(scope)}/${name}`,
				"accepted",
				"trial",
			);
			if (path === null) continue;
			const before = await ports.folder.text(projectId, path);
			if (
				before !== null &&
				parseLearnings(before).some((each) => noteId(each) === noteId(words))
			) {
				continue;
			}
			await ports.folder.append(
				projectId,
				path,
				trialNote(
					words,
					{
						at: ports.now(),
						...(note.change ? { replaces: note.change.id } : {}),
					},
					{
						isNew: before === null,
						preface: learningPreface(
							formatLearnings([words], { runId: step.runId, isNew: true, by }),
						),
					},
				),
			);
			filed.trial.push(note);
			filed.changes.push(changed(words, "trial-started", scope, path));
		}
		if (wrong.size > 0) {
			filed.changes.push({ kind: "judged", helped: [], wrong: [...wrong] });
		}
		await ports.propose({ projectId, step, notes: filed.proposed, by });
		return filed;
	};

function changed(
	text: string,
	change: KnowledgeNoteChanged["change"],
	scope: KnowledgeNoteChanged["scope"],
	file: string,
	reason?: KnowledgeNoteChanged["reason"],
): KnowledgeNoteChanged {
	return {
		kind: "changed",
		note: noteId(text),
		change,
		scope,
		file,
		...(reason ? { reason } : {}),
	};
}

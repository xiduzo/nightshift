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
	PROPOSED_LEARNINGS_DIR,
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
import {
	differentWords,
	type FiledNote,
	filedNotes,
	noteRefusal,
	noteWords,
	retiredWithoutCause,
	sameWords,
} from "../../kept";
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
		const [accepted, trial, retired] = await Promise.all([
			filedNotes(ports, projectId, "accepted"),
			filedNotes(ports, projectId, "trial"),
			filedNotes(ports, projectId, "retired"),
		]);
		const known: FiledNote[] = [...accepted, ...trial];
		const retiredForCause = retired.filter(
			(each) => !retiredWithoutCause(each.note.retired?.reason ?? null),
		);
		const wordsOf = new Map<string, ReturnType<typeof noteWords>>();
		const words = (text: string) => {
			const made = wordsOf.get(text) ?? noteWords(text);
			wordsOf.set(text, made);
			return made;
		};
		const sameAs = (text: string, among: readonly FiledNote[]) =>
			among.find((each) => noteId(each.note.text) === noteId(text)) ??
			among.find((each) => sameWords(words(each.note.text), words(text)));
		const origins = new Map<string, NoteOrigin>();
		for (const kept of known) {
			if (learningPathIn(kept.file, "accepted", "trial") === null) continue;
			const id = noteId(kept.note.text);
			const origin = noteOrigin(kept.note, kept.file);
			if (origins.get(id) !== "told") origins.set(id, origin);
		}
		const wrong = new Set<string>();
		const name = proposedLearningFileName(step);
		const waiting = await ports.folder.text(
			projectId,
			`${PROPOSED_LEARNINGS_DIR}/${name}`,
		);
		const fresh: string[] = waiting === null ? [] : parseLearnings(waiting);
		for (const note of notes) {
			const scope = note.scope ?? PROJECT_SCOPE;
			const [text] = learningNotes([note.text]);
			if (text === undefined) continue;
			const refusal =
				note.change?.kind === "retires" ? null : noteRefusal(text);
			if (refusal !== null) {
				filed.changes.push(changed(text, "refused", scope, "", refusal));
				continue;
			}
			if (!note.change) {
				if (fresh.some((each) => sameWords(words(each), words(text)))) continue;
				const inScope = known.filter((each) => inScopeOf(each.scope, scope));
				const found =
					sameAs(text, inScope) ??
					(await closeIn(
						ports,
						projectId,
						text,
						inScope.filter(
							(each) => !differentWords(words(each.note.text), words(text)),
						),
					));
				if (found) {
					filed.changes.push(
						changed(found.note.text, "seen-again", found.scope, found.file),
					);
					continue;
				}
				const before = sameAs(
					text,
					retiredForCause.filter((each) => inScopeOf(each.scope, scope)),
				);
				if (before) {
					filed.changes.push(
						changed(text, "refused", scope, before.file, "retired-before"),
					);
					continue;
				}
				fresh.push(text);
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
				parseLearnings(before).some((each) => noteId(each) === noteId(text))
			) {
				continue;
			}
			await ports.folder.append(
				projectId,
				path,
				trialNote(
					text,
					{
						at: ports.now(),
						...(note.change ? { replaces: note.change.id } : {}),
					},
					{
						isNew: before === null,
						preface: learningPreface(
							formatLearnings([text], { runId: step.runId, isNew: true, by }),
						),
					},
				),
			);
			filed.trial.push(note);
			filed.changes.push(changed(text, "trial-started", scope, path));
		}
		if (wrong.size > 0) {
			filed.changes.push({ kind: "judged", helped: [], wrong: [...wrong] });
		}
		await ports.propose({ projectId, step, notes: filed.proposed, by });
		return filed;
	};

async function closeIn(
	ports: Pick<FileLearnedNotesPorts, "closeTo">,
	projectId: string,
	text: string,
	among: readonly FiledNote[],
): Promise<FiledNote | undefined> {
	if (!ports.closeTo || among.length === 0) return undefined;
	const found = await ports
		.closeTo(
			projectId,
			text,
			among.map((each, at) => ({ id: String(at), text: each.note.text })),
		)
		.catch(() => null);
	return found ? among[Number(found.id)] : undefined;
}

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

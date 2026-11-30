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
import { noteId } from "../../../contract";
import { filedNotes } from "../../kept";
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
};

export const fileLearnedNotes =
	(ports: FileLearnedNotesPorts) =>
	async ({
		projectId,
		step,
		notes,
		by,
		readOutside,
	}: FileLearnedNotes): Promise<FiledLearnedNotes> => {
		const filed: FiledLearnedNotes = { trial: [], proposed: [] };
		if (notes.length === 0) return filed;
		const mode = await ports.mode({ projectId });
		const origins = new Map<string, NoteOrigin>();
		if (mode === "auto" && notes.some((note) => note.change)) {
			for (const kept of await filedNotes(ports, projectId, "accepted")) {
				const id = noteId(kept.note.text);
				const origin = noteOrigin(kept.note, kept.file);
				if (origins.get(id) !== "told") origins.set(id, origin);
			}
		}
		const name = proposedLearningFileName(step);
		for (const note of notes) {
			const scope = note.scope ?? PROJECT_SCOPE;
			const target = note.change ? (origins.get(note.change.id) ?? null) : null;
			const route = routeNote(
				{ scope, change: note.change ?? null },
				{ mode, readOutside, target },
			);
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
			const [words] = learningNotes([note.text]);
			if (path === null || words === undefined) continue;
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
		}
		await ports.propose({ projectId, step, notes: filed.proposed, by });
		return filed;
	};

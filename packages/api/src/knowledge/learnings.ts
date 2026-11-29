import { z } from "zod";

import { output } from "../output";
import { protectedProcedure } from "../procedures";
import { projectIn } from "../projects";
import { knowledgeProcedure, MAY, projectInput } from "./access";
import {
	learningScopeSchema,
	listedKeptLearningSchema,
	listedLearningSchema,
	listedRetiredLearningSchema,
} from "./schemas";

/** One step's proposed learnings that wait, in a project of the Space. */
const learningInput = projectInput.extend({ id: z.string().min(1).max(300) });

/** The longest note a person tells. */
const NOTE_MAX_CHARS = 2000;

/**
 * One note of a learning that waits: its step's file (the learning's `id`),
 * its place in `notes`, and its text as the person saw it. With the text, a
 * note that moved in its file is still found, and one that is gone is refused.
 */
const waitingNoteSchema = z.object({
	learningId: z.string().min(1).max(300),
	index: z.number().int().min(0).max(100_000),
	note: z.string().max(100_000).optional(),
});

/** The note as the Learnings module names it. */
function waitingNote(input: z.infer<typeof waitingNoteSchema>) {
	const { learningId: id, index, note } = input;
	return { id, index, ...(note !== undefined ? { note } : {}) };
}

/**
 * One note of a kept or a retired file: the file, by its path in the
 * knowledge folder, and the id of the note. `knowledge.keptLearnings` and
 * `knowledge.retiredLearnings` give both.
 */
const filedNoteInput = projectInput.extend({
	file: z.string().min(1).max(1000),
	id: z.string().regex(/^[0-9a-f]{16}$/),
});

/** The person who decides on a note: their name marks it in the knowledge. */
function notePerson(context: {
	session: { user: { id: string; name: string } };
}) {
	const { id, name } = context.session.user;
	return { id, name };
}

/**
 * The learnings agents proposed: what waits for a person, what a person
 * keeps, deletes or tells, and whether Night Shift proposes them.
 */
export const knowledgeLearnings = {
	/**
	 * The learnings agents proposed that wait for a person, newest first:
	 * of one project, or of every project of the Space. Each is one step's
	 * proposed learnings, with its notes and the run that proposed them.
	 */
	learnings: protectedProcedure
		.route({
			summary:
				"Lists the learnings agents proposed that wait for a person, of one project or of every project of the Space, newest first.",
		})
		.output(output(z.array(listedLearningSchema)))
		.input(z.object({ projectId: z.string().optional() }).optional())
		.handler(async ({ context, input }) => {
			const projectId = input?.projectId;
			const projectIds =
				projectId !== undefined
					? [(await projectIn(context, projectId)).projectId]
					: (await context.space.listProjects()).map(({ id }) => id);
			const [learnings, mayDecide] = await Promise.all([
				context.knowledge.learnings({ projectIds }),
				context.access.can(MAY.changeKnowledge),
			]);
			return learnings.map((learning) => ({ ...learning, mayDecide }));
		}),
	/**
	 * Keeps one step's proposed learnings: agents read them in later runs. As the
	 * review of learnings does, it changes the knowledge, so it asks a
	 * role that may start runs (ADR 4).
	 */
	keepLearning: knowledgeProcedure(
		learningInput.extend({ scope: learningScopeSchema.optional() }),
	)
		.route({
			summary:
				"Keeps the learnings of one step in the project's knowledge, where agents read them: each note for the scope it is proposed for, or all for the scope given.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.settleLearning(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				id: input.id,
				decision: "keep",
				by: notePerson(context),
				...(input.scope ? { scope: input.scope } : {}),
			}),
		),
	/** Deletes one step's proposed learnings. A role that may start runs, as for keep. */
	deleteLearning: knowledgeProcedure(learningInput)
		.route({
			summary: "Deletes the learnings of one step: agents never read them.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.settleLearning(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				id: input.id,
				decision: "delete",
				by: notePerson(context),
			}),
		),
	/**
	 * Keeps or deletes one note of a learning that waits, not the whole
	 * step's. A kept note goes where agents read it, with who kept it and
	 * when. A role that may start runs, as for keep.
	 */
	settleNote: knowledgeProcedure(
		projectInput.extend({
			...waitingNoteSchema.shape,
			decision: z.enum(["keep", "delete"]),
			/** Keep: the scope the note is kept for. Absent: the scope it is proposed for. */
			scope: learningScopeSchema.optional(),
		}),
	)
		.route({
			summary:
				"Keeps or deletes one note of the learnings that wait. Agents read a kept note in later runs: of the project, of one flow or of one node, as its scope says.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.settleNote(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				note: waitingNote(input),
				decision: input.decision,
				by: notePerson(context),
				...(input.scope ? { scope: input.scope } : {}),
			}),
		),
	/**
	 * Keeps a note the person writes, with who told it and when: agents read
	 * it in later runs. With `replaces`, it takes the place of a note that
	 * waits ("Change it"). A role that may start runs, as for keep.
	 */
	tell: knowledgeProcedure(
		projectInput.extend({
			note: z.string().trim().min(1).max(NOTE_MAX_CHARS),
			replaces: waitingNoteSchema.optional(),
			/** The scope the note is told for. Absent: the project. */
			scope: learningScopeSchema.optional(),
		}),
	)
		.route({
			summary:
				"Keeps a note a person writes in the project's knowledge, where agents read it, in place of a note that waits if one is given. With a scope: for the agents of one flow or one node only.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) => {
			const { projectId, note, replaces, scope } = input;
			const by = notePerson(context);
			const { actor, spaceId } = context;
			return context.knowledge.tellLearning(actor, {
				spaceId,
				projectId,
				note,
				by,
				...(replaces ? { replaces: waitingNote(replaces) } : {}),
				...(scope ? { scope } : {}),
			});
		}),
	/**
	 * The notes people kept in a project, of every scope, newest first
	 * (ADR 48). Each has how many steps got it in the last 30 days, a doubt
	 * when a person should look at it again, and what the runs of each flow
	 * that got it did before and since (ADR 49). Every Member reads them.
	 */
	keptLearnings: protectedProcedure
		.route({
			summary:
				"Lists the notes people kept in a project, each with its scope, who kept it, how many steps got it in the last 30 days, whether to look at it again, and the runs of each flow before and since the note.",
		})
		.output(output(z.array(listedKeptLearningSchema)))
		.input(projectInput)
		.handler(async ({ context, input }) => {
			const { projectId } = await projectIn(context, input.projectId);
			const [kept, mayDecide, moments] = await Promise.all([
				context.knowledge.keptLearnings({ projectId }),
				context.access.can(MAY.changeKnowledge),
				context.knowledge.noteMoments({ projectId }),
			]);
			const effects = await context.engine.dashboard.readNoteEffects(
				context.actor,
				{ spaceId: context.spaceId, projectId, moments },
			);
			return kept.map((note) => ({
				...note,
				effects: effects[note.id] ?? [],
				mayDecide,
			}));
		}),
	/** The notes a person retired in a project, the last retired first: what a restore takes. */
	retiredLearnings: protectedProcedure
		.route({
			summary:
				"Lists the notes a person retired in a project, each with who retired it and whether a newer note took its place.",
		})
		.output(output(z.array(listedRetiredLearningSchema)))
		.input(projectInput)
		.handler(async ({ context, input }) => {
			const { projectId } = await projectIn(context, input.projectId);
			const [retired, mayDecide] = await Promise.all([
				context.knowledge.retiredLearnings({ projectId }),
				context.access.can(MAY.changeKnowledge),
			]);
			return retired.map((note) => ({ ...note, mayDecide }));
		}),
	/**
	 * Retires one kept note: agents no longer get it or read it. It is not
	 * deleted, and `restoreNote` puts it back. A role that may start runs,
	 * as for keep.
	 */
	retireNote: knowledgeProcedure(filedNoteInput)
		.route({
			summary:
				"Retires one kept note: agents no longer get it. The note is not deleted, and a person can restore it.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.retireNote(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				note: { file: input.file, id: input.id },
				by: notePerson(context),
			}),
		),
	/** Restores one retired note at the scope it had. A role that may start runs, as for keep. */
	restoreNote: knowledgeProcedure(filedNoteInput)
		.route({
			summary:
				"Restores one retired note at the scope it had: agents get it again.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.restoreNote(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				note: { file: input.file, id: input.id },
			}),
		),
	/**
	 * Moves one kept note to another scope: the project, one flow or one
	 * node. For a note whose flow or node got another name, and for a
	 * scope that was wrong. A role that may start runs, as for keep.
	 */
	moveNote: knowledgeProcedure(
		filedNoteInput.extend({ scope: learningScopeSchema }),
	)
		.route({
			summary:
				"Moves one kept note to another scope: the agents of the project, of one flow or of one node get it from then on.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.moveNote(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				note: { file: input.file, id: input.id },
				scope: input.scope,
			}),
		),
	/**
	 * Turns the learnings from runs that ended on or off for the project, on
	 * every computer of its Space (ADR 37). It changes what waits in the
	 * knowledge, so it asks a role that may start runs (ADR 4).
	 */
	setLearnsFromRuns: knowledgeProcedure(
		projectInput.extend({ on: z.boolean() }),
	)
		.route({
			summary:
				"Turns on or off the learnings Night Shift proposes from the runs of a project that ended, on every computer of its Space.",
		})
		.output(output(z.object({ on: z.boolean() })))
		.handler(async ({ context, input }) => {
			await context.knowledge.setLearnsFromRuns(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				on: input.on,
			});
			return { on: input.on };
		}),
};

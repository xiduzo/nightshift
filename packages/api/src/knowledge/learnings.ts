import { z } from "zod";
import { output } from "../output";
import { protectedProcedure } from "../procedures";
import { projectIn } from "../projects";
import { knowledgeProcedure, MAY, projectInput } from "./access";
import {
	learnedSchema,
	listedKeptLearningSchema,
	listedRetiredLearningSchema,
	listedTrialLearningSchema,
} from "./note-schemas";
import {
	learningModeSchema,
	learningScopeSchema,
	listedLearningSchema,
} from "./schemas";

const learningInput = projectInput.extend({ id: z.string().min(1).max(300) });

const NOTE_MAX_CHARS = 2000;

const waitingNoteSchema = z.object({
	learningId: z.string().min(1).max(300),
	index: z.number().int().min(0).max(100_000),
	note: z.string().max(100_000).optional(),
});

function waitingNote(input: z.infer<typeof waitingNoteSchema>) {
	const { learningId: id, index, note } = input;
	return { id, index, ...(note !== undefined ? { note } : {}) };
}

const filedNoteInput = projectInput.extend({
	file: z.string().min(1).max(1000),
	id: z.string().regex(/^[0-9a-f]{16}$/),
});

function notePerson(context: {
	session: { user: { id: string; name: string } };
}) {
	const { id, name } = context.session.user;
	return { id, name };
}

export const knowledgeLearnings = {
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
				context.knowledge.learnings(context.actor, {
					spaceId: context.spaceId,
					projectIds,
				}),
				context.access.can(MAY.changeKnowledge),
			]);
			return learnings.map((learning) => ({ ...learning, mayDecide }));
		}),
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
	settleNote: knowledgeProcedure(
		projectInput.extend({
			...waitingNoteSchema.shape,
			decision: z.enum(["keep", "delete"]),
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
	tell: knowledgeProcedure(
		projectInput.extend({
			note: z.string().trim().min(1).max(NOTE_MAX_CHARS),
			replaces: waitingNoteSchema.optional(),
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
	trialLearnings: protectedProcedure
		.route({
			summary:
				"Lists the notes Night Shift tries in a project, each with its scope, how many steps got it, what their reports said of it, and how far its trial is.",
		})
		.output(output(z.array(listedTrialLearningSchema)))
		.input(projectInput)
		.handler(async ({ context, input }) => {
			const { projectId } = await projectIn(context, input.projectId);
			const [trial, mayDecide] = await Promise.all([
				context.knowledge.trialLearnings({ projectId }),
				context.access.can(MAY.changeKnowledge),
			]);
			return trial.map((note) => ({ ...note, mayDecide }));
		}),
	learned: protectedProcedure
		.route({
			summary:
				"Says what Night Shift learned in a project in the last days: how many notes it tried and kept, which notes it retired, and how many notes wait for a person.",
		})
		.output(output(learnedSchema))
		.input(
			projectInput.extend({
				days: z.number().int().min(1).max(90).optional(),
			}),
		)
		.handler(async ({ context, input }) => {
			const { projectId } = await projectIn(context, input.projectId);
			return context.knowledge.learned(context.actor, {
				spaceId: context.spaceId,
				projectId,
				...(input.days !== undefined ? { days: input.days } : {}),
			});
		}),
	keptLearnings: protectedProcedure
		.route({
			summary:
				"Lists the notes kept in a project, each with its scope, who kept it, how many steps got it in the last 30 days, what their reports said of it, whether to look at it again, and the runs of each flow before and since the note.",
		})
		.output(output(z.array(listedKeptLearningSchema)))
		.input(projectInput)
		.handler(async ({ context, input }) => {
			const project = await projectIn(context, input.projectId);
			const { projectId } = project;
			const [kept, mayDecide, moments] = await Promise.all([
				context.knowledge.keptLearnings(context.actor, project),
				context.access.can(MAY.changeKnowledge),
				context.knowledge.noteMoments(context.actor, project),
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
	retiredLearnings: protectedProcedure
		.route({
			summary:
				"Lists the notes retired in a project, each with who retired it, why, and whether a newer note took its place.",
		})
		.output(output(z.array(listedRetiredLearningSchema)))
		.input(projectInput)
		.handler(async ({ context, input }) => {
			const project = await projectIn(context, input.projectId);
			const [retired, mayDecide] = await Promise.all([
				context.knowledge.retiredLearnings(context.actor, project),
				context.access.can(MAY.changeKnowledge),
			]);
			return retired.map((note) => ({ ...note, mayDecide }));
		}),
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
	keepNote: knowledgeProcedure(filedNoteInput)
		.route({
			summary:
				"Keeps one note that is on trial, by hand: its trial ends and agents get it as a kept note. A kept note that it replaces is retired.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.knowledge.keepNote(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				note: { file: input.file, id: input.id },
				by: notePerson(context),
			}),
		),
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
	setLearningMode: knowledgeProcedure(
		projectInput.extend({ mode: learningModeSchema }),
	)
		.route({
			summary:
				"Chooses how a project learns from its runs, on every computer of its Space: off, ask (each note waits for a person) or auto (Night Shift tries a note, and only the exceptions wait).",
		})
		.output(output(z.object({ mode: learningModeSchema })))
		.handler(async ({ context, input }) => {
			await context.knowledge.setLearningMode(context.actor, {
				spaceId: context.spaceId,
				projectId: input.projectId,
				mode: input.mode,
			});
			return { mode: input.mode };
		}),
};

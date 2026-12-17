import {
	type HeldStartPreview,
	type HeldStartView,
	startRunRequestSchema,
} from "@nightshift/engine";
import { cleanerWaitMinutesSchema, labelSchema } from "@nightshift/flows";
import { z } from "zod";

import { exact, output, stream } from "../output";
import { openedStream, protectedProcedure } from "../procedures";
import { runDetailSchema } from "./detail-schemas";
import { artifactSchema, runFilesSchema } from "./file-schemas";
import { ownDeviceSchema, placementSchema } from "./placement-schemas";
import { runProcedure, runSpaceOf } from "./run-space";
import { stepDetailSchema } from "./step-schemas";
import {
	runAgainPreviewSchema,
	runStatusSchema,
	runSummarySchema,
} from "./summary-schemas";
import {
	runStreamItemSchema,
	stepTranscriptSchema,
} from "./transcript-schemas";

const RUNS_PAGE_MAX = 200;

const heldStartSchema = exact<HeldStartView>()(
	z.object({
		holdId: z.string(),
		projectId: z.string(),
		scheduleId: z.string().nullable(),
		flowName: z.string().nullable(),
		startedBy: z.string().nullable(),
		at: z.number(),
		startAt: z.number(),
		latest: z.number(),
		share: z.number(),
	}),
);

const heldStartPreviewSchema = exact<HeldStartPreview>()(
	z.object({
		pick: z
			.object({
				at: z.number(),
				share: z.number(),
				source: z.enum(["forecast", "usual"]),
				now: z.boolean(),
			})
			.nullable(),
		window: z.object({ from: z.number(), until: z.number() }),
		hours: z.array(
			z.object({
				at: z.number(),
				forecast: z
					.object({
						share: z.number(),
						sun: z.number(),
						wind: z.number(),
						cleaner: z.boolean(),
					})
					.nullable(),
				usual: z
					.object({ usual: z.number(), low: z.number(), high: z.number() })
					.nullable(),
			}),
		),
		years: z.object({ first: z.number(), last: z.number() }).nullable(),
	}),
);

const heldRequestSchema = z.object({ holdId: z.string().min(1).max(64) });

const STEP_TRANSCRIPT_MS = 8_000;

export const runs = {
	placements: protectedProcedure
		.route({
			summary:
				"Lists the Devices a run of the project can run on, this computer first.",
		})
		.output(output(z.array(placementSchema)))
		.input(z.object({ projectId: z.string() }))
		.handler(({ context, input }) =>
			context.space.listPlacements(input.projectId),
		),
	list: protectedProcedure
		.route({
			summary:
				"Lists the runs of the Space, or of one project, newest first: all of them, or one page.",
		})
		.output(output(z.array(runSummarySchema)))
		.input(
			z
				.object({
					projectId: z.string().optional(),
					limit: z.number().int().min(1).max(RUNS_PAGE_MAX).optional(),
					cursor: z
						.object({
							createdAt: z.number(),
							id: z.string(),
							lastActivityAt: z.number(),
						})
						.optional(),
					statuses: z.array(runStatusSchema).min(1).optional(),
					order: z.enum(["started", "activity"]).optional(),
				})
				.optional(),
		)
		.handler(({ context, input }) => context.space.listRuns(input)),
	get: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary:
				"Reads one run of any of the Person's Spaces: its flow, steps, resumes, commands and variables.",
		})
		.output(output(runDetailSchema))
		.handler(({ context, input }) =>
			context.engine.runs.get(context.actor, input),
		),
	step: runProcedure(z.object({ runId: z.string(), stepId: z.string() }))
		.route({
			summary:
				"Reads one step of a run with the prompt of each session and each item it ran.",
		})
		.output(output(stepDetailSchema))
		.handler(({ context, input }) =>
			context.engine.runs.step(context.actor, input),
		),
	stepTranscript: runProcedure(
		z.object({ runId: z.string(), stepId: z.string() }),
	)
		.route({
			summary:
				"Reads the saved transcript of one step of a run, all of it at once.",
		})
		.output(output(stepTranscriptSchema))
		.handler(({ context, input, signal }) => {
			const bound = AbortSignal.timeout(STEP_TRANSCRIPT_MS);
			return context.engine.runs.stepTranscript(context.actor, {
				...input,
				signal: signal ? AbortSignal.any([signal, bound]) : bound,
			});
		}),
	serviceLog: runProcedure(
		z.object({
			runId: z.string(),
			nodeId: z.string(),
			scopeKey: z.string(),
		}),
	)
		.route({ summary: "Reads the end of the log of a service of a run." })
		.output(output(z.object({ text: z.string().nullable() })))
		.handler(async ({ context, input }) => {
			const { space } = await runSpaceOf(context, input.runId);
			return {
				text: await space.serviceLog(input.runId, {
					nodeId: input.nodeId,
					scopeKey: input.scopeKey,
				}),
			};
		}),
	artifacts: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary: "Lists the files the agents and commands of a run kept.",
		})
		.output(output(z.array(artifactSchema)))
		.handler(async ({ context, input }) => {
			const { space } = await runSpaceOf(context, input.runId);
			return space.listArtifacts(input.runId);
		}),
	files: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary:
				"Lists the files in the folder of a run of a project without a folder, and when they are removed.",
		})
		.output(output(runFilesSchema))
		.handler(async ({ context, input }) => {
			const { space } = await runSpaceOf(context, input.runId);
			return space.listRunFiles(input.runId);
		}),
	start: protectedProcedure
		.route({
			summary:
				"Starts a run of a flow file, or of a flow given inline, or a test run of a flow file.",
		})
		.output(output(runSummarySchema))
		.input(startRunRequestSchema)
		.handler(({ context, input }) =>
			context.space.startRun({
				...input,
				startedBy: context.session.user.id,
			}),
		),
	startAgain: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary:
				"Starts a new run of the newest flow from a run that failed, was stopped or was interrupted. The new run keeps the finished steps that did not change.",
		})
		.output(output(runSummarySchema))
		.handler(async ({ context, input }) => {
			const { space } = await runSpaceOf(context, input.runId);
			return space.startRunAgain(input.runId);
		}),
	againPreview: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary:
				"Says how many steps a run keeps when it starts again with the newest flow, and at which nodes the new run goes on.",
		})
		.output(output(runAgainPreviewSchema))
		.handler(async ({ context, input }) => {
			const { space } = await runSpaceOf(context, input.runId);
			return space.previewRunAgain(input.runId);
		}),
	hold: protectedProcedure
		.route({
			summary:
				"Starts a run in the cleanest hour of a wait, from the grid forecast of this computer. It starts at once when this hour is the cleanest or no forecast is known.",
		})
		.output(
			output(
				z.discriminatedUnion("kind", [
					z.object({ kind: z.literal("run"), runId: z.string() }),
					z.object({ kind: z.literal("held"), held: heldStartSchema }),
				]),
			),
		)
		.input(
			z.object({
				start: startRunRequestSchema,
				waitMinutes: cleanerWaitMinutesSchema,
			}),
		)
		.handler(async ({ context, input }) => {
			const result = await context.engine.runs.hold(context.actor, {
				spaceId: context.spaceId,
				input: input.start,
				waitMinutes: input.waitMinutes,
			});
			return result.kind === "run"
				? { kind: "run" as const, runId: result.run.id }
				: result;
		}),
	previewHold: protectedProcedure
		.route({
			summary:
				"Names the hour a start would wait for, from the grid forecast of this computer, without holding it.",
		})
		.output(output(heldStartPreviewSchema))
		.input(
			z.object({
				waitMinutes: cleanerWaitMinutesSchema,
				stopAt: z.number().int().positive().optional(),
				from: z.number().int().positive().optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.engine.runs.previewHold(context.actor, {
				spaceId: context.spaceId,
				...input,
			}),
		),
	held: protectedProcedure
		.route({
			summary:
				"Lists the starts that wait for a cleaner hour on this computer, of the Space or of one project.",
		})
		.output(output(z.array(heldStartSchema)))
		.input(z.object({ projectId: z.string().optional() }).default({}))
		.handler(({ context, input }) =>
			context.engine.runs.listHeld(context.actor, {
				spaceId: context.spaceId,
				...input,
			}),
		),
	startHeldNow: protectedProcedure
		.route({ summary: "Starts a run that waits for a cleaner hour now." })
		.output(output(z.object({ runId: z.string() })))
		.input(heldRequestSchema)
		.handler(({ context, input }) =>
			context.engine.runs.startHeldNow(context.actor, {
				spaceId: context.spaceId,
				holdId: input.holdId,
			}),
		),
	cancelHeld: protectedProcedure
		.route({ summary: "Removes a start that waits for a cleaner hour." })
		.output(output(z.void()))
		.input(heldRequestSchema)
		.handler(({ context, input }) =>
			context.engine.runs.cancelHeld(context.actor, {
				spaceId: context.spaceId,
				holdId: input.holdId,
			}),
		),
	useful: runProcedure(z.object({ runId: z.string(), useful: z.boolean() }))
		.route({
			summary: "Records whether you found this run useful.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.markUseful(context.actor, input),
		),
	stop: runProcedure(
		z.object({
			runId: z.string(),
			when: z.enum(["now", "after-step", "cancel-after-step"]).optional(),
		}),
	)
		.route({ summary: "Stops a run now, or after its running step." })
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.stop(context.actor, input),
		),
	move: runProcedure(
		z.object({ runId: z.string(), deviceId: z.string().min(1).max(64) }),
	)
		.route({
			summary: "Moves the walk of a run to another of the Person's Devices.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.move(context.actor, {
				runId: input.runId,
				to: input.deviceId,
			}),
		),
	releaseLease: runProcedure(
		z.object({ runId: z.string(), name: z.string().min(1).max(500) }),
	)
		.route({
			summary: "Lets go of a lease a run holds, so another run can take it.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.releaseLease(context.actor, input),
		),
	moveTargets: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary:
				"Lists the Person's own Devices that can walk the run from here on.",
		})
		.output(output(z.array(ownDeviceSchema)))
		.handler(({ context, input }) =>
			context.engine.runs.moveTargets(context.actor, input),
		),
	devices: protectedProcedure
		.route({
			summary:
				"Lists the Person's Devices for a project: online or not, with a Clone or not. With ownOnly, without other persons' Devices.",
		})
		.output(output(z.array(ownDeviceSchema)))
		.input(
			z.object({
				projectId: z.string(),
				ownOnly: z.boolean().optional(),
			}),
		)
		.handler(({ context, input }) =>
			context.space.listDevices(input.projectId, input.ownOnly),
		),
	resume: runProcedure(
		z.object({ runId: z.string(), prompt: z.string().min(1).optional() }),
	)
		.route({
			summary:
				"Continues a run that is not going at its last step, or wakes a sleeping one.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.resume(context.actor, input),
		),
	restartStep: runProcedure(
		z.object({
			runId: z.string(),
			stepId: z.string().min(1).optional(),
			prompt: z.string().min(1).optional(),
		}),
	)
		.route({
			summary: "Stops the running step of a run and starts it again at once.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.restartStep(context.actor, input),
		),
	rerun: runProcedure(
		z.object({
			runId: z.string(),
			nodeId: z.string().min(1),
			stepId: z.string().min(1).optional(),
			prompt: z.string().min(1).optional(),
			fresh: z.boolean().optional(),
		}),
	)
		.route({ summary: "Runs a run again from one node of its own flow." })
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.rerun(context.actor, input),
		),
	watch: runProcedure(
		z.object({ runId: z.string(), afterSeq: z.number().int().optional() }),
	)
		.route({
			summary:
				"Streams the status, steps and transcript of a run: what is saved first, then live.",
		})
		.output(stream(runStreamItemSchema))
		.handler(
			openedStream(({ context, input, signal }) =>
				context.engine.runs.watch(context.actor, { ...input, signal }),
			),
		),
	takeOver: runProcedure(z.object({ runId: z.string() }))
		.route({
			summary:
				"Records that you took a run over by hand with its take-over command.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.takeOver(context.actor, input),
		),
	signal: runProcedure(z.object({ runId: z.string(), name: labelSchema }))
		.route({ summary: "Sends a signal to a run whose Wait node waits for it." })
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.engine.runs.signal(context.actor, input),
		),
};

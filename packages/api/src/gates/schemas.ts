import type {
	InboxAnsweredGate,
	InboxGate,
	OpenGate,
} from "@nightshift/engine";
import {
	answerFilesSchema,
	askFormSchema,
	gateUrgencySchema,
} from "@nightshift/flows";
import { z } from "zod";

import { exact } from "../output";
import {
	gateChoiceSchema,
	gateDeadlineSchema,
	runResultSchema,
	runStatusSchema,
	runWalkerSchema,
} from "../runs";

const briefPartSchema = z.enum([
	"urgency",
	"situation",
	"background",
	"recommendation",
	"impacts",
]);

const gateBriefSchema = z.object({
	urgencyBy: z.enum(["flow", "model", "default"]),
	situation: z.string().nullable(),
	background: z.array(
		z.object({ text: z.string(), source: z.string().nullable() }),
	),
	recommendation: z
		.object({ option: z.string().nullable(), reason: z.string().nullable() })
		.nullable(),
	byModel: z.array(briefPartSchema),
});

export const openGateSchema = exact<OpenGate>()(
	z.object({
		spaceId: z.string(),
		runId: z.string(),
		runTitle: z.string(),
		flowName: z.string().nullable(),
		projectId: z.string(),
		projectName: z.string(),
		stepId: z.string(),
		nodeId: z.string(),
		question: z.string(),
		choices: z.array(gateChoiceSchema),
		urgency: gateUrgencySchema,
		brief: gateBriefSchema,
		lockScreen: z.boolean(),
		openedAt: z.number(),
		deadline: gateDeadlineSchema.nullable(),
		form: askFormSchema.nullable(),
		walker: runWalkerSchema,
		answerPending: z.boolean(),
		answerDropped: z.string().nullable(),
		branchesWork: z.boolean(),
	}),
);

export const inboxGateSchema = exact<InboxGate>()(
	openGateSchema.extend({
		spaceName: z.string(),
		canAnswer: z.boolean(),
	}),
);

export const answeredGateSchema = exact<InboxAnsweredGate>()(
	openGateSchema
		.pick({
			spaceId: true,
			runId: true,
			runTitle: true,
			flowName: true,
			projectId: true,
			projectName: true,
			stepId: true,
			nodeId: true,
			question: true,
			choices: true,
			urgency: true,
			brief: true,
			openedAt: true,
		})
		.extend({
			spaceName: z.string(),
			closedAt: z.number(),
			answeredBy: z.enum(["person", "deadline"]).nullable(),
			answer: z.string().nullable(),
			note: z.string().nullable(),
			run: z.object({
				status: runStatusSchema,
				result: runResultSchema.nullable(),
			}),
		}),
);

export const gateAnswerSchema = z.object({
	runId: z.string().min(1),
	stepId: z.string().min(1),
	choice: z.string().min(1),
	note: z.string().optional(),
	data: z.json().optional(),
	files: answerFilesSchema.optional(),
	via: z.enum(["web", "phone", "lock_screen", "_OTHER"]).optional(),
});

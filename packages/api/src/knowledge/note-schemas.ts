import type {
	KeptNote,
	Learned,
	RetiredNote,
	TrialLearning,
} from "@nightshift/engine";
import { z } from "zod";

import { noteEffectSchema } from "../dashboard";
import { exact } from "../output";
import { learningScopeSchema } from "./schemas";

const filedNoteShape = {
	id: z.string(),
	text: z.string(),
	scope: learningScopeSchema,
	by: z.string().nullable(),
	how: z.enum(["told", "kept"]).nullable(),
	origin: z.enum(["told", "learned"]),
	day: z.string().nullable(),
	file: z.string(),
};

const noteChangeReasonSchema = z.enum([
	"wrong-reports",
	"runs-worse",
	"not-worse",
	"helped",
	"not-helped",
	"few-runs",
	"replaced",
	"stranded",
	"unused",
	"left-out",
	"too-short",
	"only-ids",
	"not-alone",
	"one-day",
	"retired-before",
	"rule-corrected",
	"same-note",
]);

const noteLastChangeSchema = z
	.object({
		change: z.enum(["trial-started", "kept", "retired", "waits", "restored"]),
		reason: noteChangeReasonSchema.nullable(),
		at: z.number(),
		runId: z.string().nullable(),
	})
	.nullable();

const noteReportsShape = {
	helped: z.number(),
	wrong: z.number(),
	seenAgain: z.number(),
};

const keptLearningSchema = exact<KeptNote>()(
	z.object({
		...filedNoteShape,
		given: z.number(),
		lastGivenAt: z.number().nullable(),
		doubt: z.enum(["stranded", "left-out", "unused"]).nullable(),
		...noteReportsShape,
		lastChange: noteLastChangeSchema,
	}),
);

export const listedKeptLearningSchema = keptLearningSchema.extend({
	effects: z.array(noteEffectSchema),
	mayDecide: z.boolean(),
});

const retiredLearningSchema = exact<RetiredNote>()(
	z.object({
		...filedNoteShape,
		retiredBy: z.string().nullable(),
		retiredDay: z.string().nullable(),
		replaced: z.boolean(),
		reason: z.string().nullable(),
		lastChange: noteLastChangeSchema,
	}),
);

export const listedRetiredLearningSchema = retiredLearningSchema.extend({
	mayDecide: z.boolean(),
});

const trialLearningSchema = exact<TrialLearning>()(
	z.object({
		id: z.string(),
		text: z.string(),
		scope: learningScopeSchema,
		origin: z.enum(["told", "learned"]),
		file: z.string(),
		day: z.string().nullable(),
		replaces: z
			.object({ id: z.string(), text: z.string().nullable() })
			.nullable(),
		given: z.number(),
		...noteReportsShape,
		progress: z.object({
			runs: z.number(),
			runsNeeded: z.number(),
			days: z.number(),
			daysNeeded: z.number(),
		}),
		lastChange: noteLastChangeSchema,
	}),
);

export const listedTrialLearningSchema = trialLearningSchema.extend({
	mayDecide: z.boolean(),
});

export const learnedSchema = exact<Learned>()(
	z.object({
		since: z.number(),
		days: z.number(),
		learned: z.number(),
		proved: z.number(),
		restored: z.number(),
		retired: z.array(
			z.object({
				id: z.string(),
				text: z.string(),
				scope: learningScopeSchema,
				file: z.string(),
				reason: noteChangeReasonSchema.nullable(),
				at: z.number(),
			}),
		),
		waiting: z.number(),
	}),
);

import type {
	AskedQuestion,
	KeptLearning,
	KnowledgeEvaluation,
	KnowledgeFile,
	KnowledgeHit,
	KnowledgeMap,
	KnowledgeMeaningStatus,
	KnowledgeQuestion,
	KnowledgeText,
	KnowledgeUseReport,
	LinkLook,
	RetiredLearning,
	WaitingLearning,
} from "@nightshift/engine";
import {
	knowledgeSourceSchema,
	type LearningScope,
	pageReaderSettingSchema,
} from "@nightshift/flows";
import { z } from "zod";

import { noteEffectSchema } from "../dashboard";
import { exact } from "../output";
import { runStatusSchema } from "../runs";

/** One file of a project's knowledge folder. */
export const knowledgeFileSchema = exact<KnowledgeFile>()(
	z.object({
		/** Relative to the folder, with `/` between its parts. */
		path: z.string(),
		/** Bytes. */
		size: z.number(),
		/** Epoch ms. */
		changedAt: z.number(),
		/** Larger than 10 MB: it stays on the computer that synced it. */
		local: z.literal(true).optional(),
	}),
);

/** A flow of the project that calls a `kit:knowledge/*` kit to fill the knowledge. */
const knowledgeSyncSchema = z.object({
	flow: z.string(),
	kits: z.array(z.string()),
	/** The source, when the flow is one the Knowledge page made and can edit. */
	source: knowledgeSourceSchema.nullable(),
	/** The computer a source's Subflow names: a folder source syncs there. `here`: this one. */
	computer: z.object({ name: z.string(), here: z.boolean() }).nullable(),
	/** Its schedule at set times, if it has one. */
	schedule: z
		.object({
			cron: z.string(),
			enabled: z.boolean(),
			/** The Device its runs run on, by its id. */
		})
		.nullable(),
	/** Its latest run among the project's recent ones: when it ended, else started. */
	lastRun: z
		.object({ id: z.string(), status: runStatusSchema, at: z.number() })
		.nullable(),
	/** Its last sync failed, or it has not synced in a week. Null: nothing to do. */
	health: z.enum(["failed", "stale"]).nullable(),
});

/** A project's knowledge in its Space, and the flows that fill it. */
export const knowledgeSchema = z.object({
	/** Every file but the index, by path. */
	files: z.array(knowledgeFileSchema),
	/** So many files that an agent reads it badly. */
	tooLarge: z.boolean(),
	/** The flows that fill the knowledge, by name. */
	syncs: z.array(
		knowledgeSyncSchema.extend({
			/** What the person may do with this source: the server refuses the rest. */
			may: z.object({
				/** Start a sync now. */
				sync: z.boolean(),
				/** Edit it. Only a source the page made. */
				edit: z.boolean(),
				/** Remove it, with its schedule. Only a source the page made. */
				remove: z.boolean(),
				/** Remove its files too. */
				removeFiles: z.boolean(),
			}),
		}),
	),
	/** How many learnings agents proposed that wait for a person. */
	proposed: z.number(),
	/** The flows of the project that review the learnings, by name. */
	reviews: z.array(z.string()),
	/** The project's Space is not a personal one: each of its Members reads the knowledge. */
	shared: z.boolean(),
	/** What the person may do with the sources: the server refuses the rest. */
	can: z.object({
		/** Add a source, or edit one. */
		save: z.boolean(),
		/** Remove a source. */
		remove: z.boolean(),
		/** Start runs: sync a source now, review the learnings, remove a source's files, mark questions, turn search by meaning on or off. */
		startRuns: z.boolean(),
		/** Change when a source syncs on its own: this computer's owner only. */
		schedules: z.boolean(),
	}),
	/** Night Shift proposes learnings from the runs of the project that ended (ADR 37). */
	learnsFromRuns: z.boolean(),
	/** A step gets at most this many kept notes before it starts (ADR 46). */
	notesPerStep: z.number(),
	/** The page reader of the Web pages source and of the quick look at a link (ADR 39). */
	reader: pageReaderSettingSchema,
	/** The secret of that reader is saved where this computer finds it. Always true for Night Shift's own reader. */
	readerReady: z.boolean(),
});
export type KnowledgePage = z.infer<typeof knowledgeSchema>;

/**
 * The scope of a learning (ADR 47): the project, one of its flows by name,
 * or one node of a flow, by its path from that flow through the Subflow
 * nodes ("review/fix").
 */
export const learningScopeSchema = exact<LearningScope>()(
	z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("project") }),
		z.object({ kind: z.literal("flow"), flow: z.string().min(1).max(60) }),
		z.object({
			kind: z.literal("node"),
			flow: z.string().min(1).max(60),
			node: z.string().min(1).max(1000),
		}),
	]),
);

/** One step's proposed learnings that wait for a person: keep them or delete them. */
const waitingLearningSchema = exact<WaitingLearning>()(
	z.object({
		/** What keeps or deletes it. */
		id: z.string(),
		/** The run whose step proposed it. */
		runId: z.string(),
		/** That step. Null for a run from before steps had proposed learnings of their own. */
		stepId: z.string().nullable(),
		/** What the agent proposed to learn, one note each. Empty: the text cannot be read now. */
		notes: z.array(z.string()),
		/** The scope each note is proposed for, one per note, in their order: the project, a flow or a node (ADR 47). */
		scopes: z.array(learningScopeSchema),
		/**
		 * The change each note proposes to a kept note, one per note, in
		 * their order (ADR 48). Null: a new note. `replaces`: Keep also
		 * retires that kept note. `retires`: Keep retires it and keeps
		 * nothing, and the note says why. `note`: the words of the kept note.
		 * Null: it is gone, and Keep is refused.
		 */
		changes: z.array(
			z
				.object({
					kind: z.enum(["replaces", "retires"]),
					id: z.string(),
					note: z.string().nullable(),
				})
				.nullable(),
		),
		/** Epoch ms: when the step last added to it. */
		proposedAt: z.number(),
		/** The notes close to each note, one list per note, in their order. Absent: none. */
		nearTo: z
			.array(
				z.array(
					z.object({
						/** The name of the file the other note is in. */
						id: z.string(),
						/** Its text, to compare. */
						note: z.string(),
						/** A person kept it. Otherwise it waits too. */
						kept: z.boolean(),
						/** How close, as a cosine. It does not say whether they agree. */
						similarity: z.number(),
					}),
				),
			)
			.optional(),
	}),
);

/** A proposed learning that waits, with the project it is for. */
const projectLearningSchema = waitingLearningSchema.extend({
	projectId: z.string(),
});

/** A proposed learning in the list of what waits, with what the person may do with it. */
export const listedLearningSchema = projectLearningSchema.extend({
	/** Whether the person's role lets them keep or delete it: the server refuses it otherwise. */
	mayDecide: z.boolean(),
});

/** What every listed note says: one a person kept, or one a person retired. */
const filedNoteShape = {
	/** The id of the note: the same words have the same id. With `file`, it names the note. */
	id: z.string(),
	text: z.string(),
	/** The scope it has, or had: the project, a flow or a node. */
	scope: learningScopeSchema,
	/** Who kept or told it. Null: its file does not say. */
	by: z.string().nullable(),
	/** `told`: that person wrote it. `kept`: that person kept what was proposed. */
	how: z.enum(["told", "kept"]).nullable(),
	/** The day it was kept or told (`2026-11-16`). Null: its file does not say. */
	day: z.string().nullable(),
	/** Its file, by its path in the knowledge folder. */
	file: z.string(),
};

/** One note people kept, with how often steps got it and why to look at it again (ADR 48). */
const keptLearningSchema = exact<KeptLearning>()(
	z.object({
		...filedNoteShape,
		/** How many steps got it before they started, in the last 30 days. */
		given: z.number(),
		/** Epoch ms: when a step last got it in those days. Null: none did. */
		lastGivenAt: z.number().nullable(),
		/**
		 * Why a person should look at it again. `stranded`: the project no
		 * longer has its flow or node. `left-out`: steps in its scope got
		 * notes in the last 30 days, and never this one. `unused`: kept more
		 * than 30 days ago, and no step ran in its scope in the last 30
		 * days. Null: no reason.
		 */
		doubt: z.enum(["stranded", "left-out", "unused"]).nullable(),
	}),
);

/** A kept note in the list, with what the runs did since it and what the person may do with it. */
export const listedKeptLearningSchema = keptLearningSchema.extend({
	/**
	 * The runs of each flow that got the note, before and since the first
	 * run that got it (ADR 49): at most 3 flows, the flow with the most
	 * runs first. Empty: no run of a flow got it.
	 */
	effects: z.array(noteEffectSchema),
	/** Whether the person's role lets them retire or move it. */
	mayDecide: z.boolean(),
});

/** One note a person retired (ADR 48). */
const retiredLearningSchema = exact<RetiredLearning>()(
	z.object({
		...filedNoteShape,
		/** Who retired it. Null: its file does not say. */
		retiredBy: z.string().nullable(),
		/** The day it was retired. Null: its file does not say. */
		retiredDay: z.string().nullable(),
		/** A newer note took its place. */
		replaced: z.boolean(),
	}),
);

/** A retired note in the list, with what the person may do with it. */
export const listedRetiredLearningSchema = retiredLearningSchema.extend({
	/** Whether the person's role lets them restore it. */
	mayDecide: z.boolean(),
});

/** A file a knowledge search found. */
export const knowledgeHitSchema = exact<KnowledgeHit>()(
	z.object({
		/** Relative to the folder, with `/` between its parts. */
		path: z.string(),
		title: z.string(),
		/** The heading of the section the hit is in. Null: no heading above it. */
		section: z.string().nullable(),
		/** The line where that section starts, from 1: of the file, or of its page. */
		line: z.number(),
		/** The page of a PDF that section is on, from 1. Null: the file has no pages. */
		page: z.number().nullable(),
		/** A short excerpt of the section. `match` parts are the words found. */
		snippet: z.array(z.object({ text: z.string(), match: z.boolean() })),
		/** How well it matches: higher is better, within one search. */
		score: z.number(),
		/** How the search found it: by its words, by its meaning, or both. */
		found: z.array(z.enum(["words", "meaning"])),
	}),
);

/** Whether search by meaning works for a project on this computer. */
export const knowledgeMeaningSchema = exact<KnowledgeMeaningStatus>()(
	z.object({
		/**
		 * `off`: search by meaning is off. `turned-off`: a person turned it
		 * off for the project. `no-ollama`: Ollama does not answer.
		 * `no-model`: Ollama does not have the model. `downloading`: the
		 * model is on its way. `preparing`: the first vectors are on their
		 * way. `failed`: the last preparation stopped, and it tries again.
		 * `on`: search finds by meaning.
		 */
		state: z.enum([
			"off",
			"turned-off",
			"no-ollama",
			"no-model",
			"downloading",
			"preparing",
			"failed",
			"on",
		]),
		/** The embedding model. Null when it is off. */
		model: z.string().nullable(),
		/** Sections with a vector, of `total`. */
		done: z.number(),
		total: z.number(),
		/** Where the model runs: null on this computer, else the host name of its Ollama. */
		where: z.string().nullable(),
		/** While `downloading`: how far the download of the model is, in percent. */
		percent: z.number().nullable(),
	}),
);

/** One file of a project's knowledge, its text cut at the size asked for. */
export const knowledgeTextSchema = exact<KnowledgeText>()(
	z.object({
		path: z.string(),
		title: z.string(),
		text: z.string(),
		/** Bytes of the whole file. */
		size: z.number(),
		/** The text stops before the file ends. */
		truncated: z.boolean(),
		/** Where the text starts, for a read from a spot. Absent: the start of the file. */
		from: z
			.object({ line: z.number(), page: z.number().nullable() })
			.optional(),
	}),
);

/** Where a search put a file: its section, and how it found it. */
const useHitSchema = z.object({
	path: z.string(),
	section: z.string().nullable(),
	line: z.number(),
	page: z.number().nullable(),
	found: z.array(z.enum(["words", "meaning"])),
});

/** A question of the project's question set, and the files that answer it. */
const knowledgeQuestionSchema = exact<KnowledgeQuestion>()(
	z.object({
		query: z.string(),
		answers: z.array(z.string()),
		markedAt: z.number(),
		by: z.string().nullable(),
	}),
);

/** A question agents asked, and what its last asking found. */
const askedSchema = exact<AskedQuestion>()(
	z.object({
		query: z.string(),
		times: z.number(),
		lastAt: z.number(),
		runId: z.string().nullable(),
		stepId: z.string().nullable(),
		hits: z.array(useHitSchema),
	}),
);

/** A question agents asked, what its last asking found, and its answers when it is in the set. */
const askedQuestionSchema = askedSchema.extend({
	/** The files a person marked as its answer. Null: not in the question set. */
	answers: z.array(z.string()).nullable(),
});

/** The questions agents asked a project's knowledge, and its question set. */
export const knowledgeQuestionsSchema = z.object({
	asked: z.array(askedQuestionSchema),
	set: z.array(knowledgeQuestionSchema),
});

const modeResultSchema = z
	.object({
		/** Questions with a right file in the top `k`. */
		found: z.number(),
		/** `found` of all questions, 0 to 1. */
		recall: z.number(),
		/** The mean of 1 / rank of the first right file. */
		mrr: z.number(),
		/** Questions with all their right files in the top `k`. */
		allFound: z.number(),
		/** The mean nDCG at 10, 0 to 1. */
		ndcg: z.number(),
	})
	.nullable();

const rankSchema = z.number().nullable();

/** The question set against each way to search: recall at 5, and the rank of each question's first right file. */
export const knowledgeEvaluationSchema = exact<KnowledgeEvaluation>()(
	z.object({
		at: z.number(),
		questions: z.number(),
		k: z.number(),
		minQuestions: z.number(),
		minGainPoints: z.number(),
		meaning: knowledgeMeaningSchema,
		modes: z.object({
			words: modeResultSchema,
			meaning: modeResultSchema,
			both: modeResultSchema,
		}),
		rows: z.array(
			z.object({
				query: z.string(),
				answers: z.array(z.string()),
				ranks: z.object({
					words: rankSchema,
					meaning: rankSchema,
					both: rankSchema,
				}),
			}),
		),
		/** `too-few`: fewer marked questions than `minQuestions`. `keep`: search by meaning finds more. `turn-off`: words alone find as much. `unavailable`: search by meaning does not work now. */
		advice: z.enum(["too-few", "keep", "turn-off", "unavailable"]),
	}),
);

/** How agents used each file of a project's knowledge, and which files no run used lately. */
export const knowledgeUseSchema = exact<KnowledgeUseReport>()(
	z.object({
		since: z.number(),
		unusedDays: z.number(),
		runsUsedIt: z.boolean(),
		files: z.array(
			z.object({
				path: z.string(),
				found: z.number(),
				read: z.number(),
				lastAt: z.number(),
				lastRunAt: z.number().nullable(),
			}),
		),
		/** The paths of the files no run used lately. A file no agent ever touched is here and not in `files`. */
		unused: z.array(z.string()),
	}),
);

/**
 * What waits for a person on the Knowledge page, in the order a person meets
 * it. `id` stays the same while a task asks the same thing. `node`: the node of
 * the Map it is about, if it has one.
 */
export const reviewTaskSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("source"),
		id: z.string(),
		node: z.null(),
		sync: knowledgeSyncSchema,
	}),
	z.object({
		kind: z.literal("learning"),
		id: z.string(),
		node: z.string(),
		learning: projectLearningSchema,
	}),
	z.object({
		kind: z.literal("question"),
		id: z.string(),
		node: z.string(),
		question: askedSchema,
	}),
	z.object({
		kind: z.literal("unused"),
		id: z.string(),
		node: z.null(),
		files: z.array(knowledgeFileSchema),
	}),
]);

/** The Map: the files, their topics, and what connects to them. */
export const knowledgeMapSchema = exact<KnowledgeMap>()(
	z.object({
		nodes: z.array(
			z.object({
				id: z.string(),
				kind: z.enum(["file", "topic", "question", "learning"]),
				label: z.string(),
				path: z.string().nullable(),
				degree: z.number(),
			}),
		),
		edges: z.array(
			z.object({
				id: z.string(),
				source: z.string(),
				target: z.string(),
				kind: z.enum(["mentions", "links", "found", "touches", "close"]),
			}),
		),
		filesLeftOut: z.number(),
		notTopics: z.array(z.string()),
	}),
);

/** The quick look at one link a person tells: what it is, before anything is saved (ADR 39). */
export const linkLookSchema = exact<LinkLook>()(
	z.object({
		/** The link as it was given. */
		url: z.string(),
		/**
		 * `page`: one page. `section`: the page starts a folder of more pages.
		 * `feed`: an RSS, Atom or JSON feed. `file`: a PDF, Word or text file.
		 * `signin`: the page asks to sign in. `media`: video or audio. `gone`:
		 * nothing there. `needs-browser`: the text shows only in a browser.
		 * `blocked`: the site keeps readers out. `failed`: no answer.
		 */
		kind: z.enum([
			"page",
			"section",
			"feed",
			"file",
			"signin",
			"media",
			"gone",
			"needs-browser",
			"blocked",
			"failed",
		]),
		/** Null when the look found none. */
		title: z.string().nullable(),
		/** For a page or a section: the pages that share its folder. Null: no other page found. */
		section: z
			.object({
				folder: z.string(),
				pages: z.number(),
				/** Where the count comes from: the sitemap, the reader's own map, or the page's links. */
				from: z.enum(["sitemap", "map", "links"]),
				/** The link starts the folder, not one article in it. */
				starts: z.boolean(),
			})
			.nullable(),
		/** For a page: the feed it names. */
		feed: z.string().nullable(),
		/** For a feed: its items, and how many it had a week over the last four weeks. */
		items: z
			.object({ count: z.number(), perWeek: z.number().nullable() })
			.nullable(),
		/** For a file: what it is. */
		fileType: z.enum(["pdf", "word", "text"]).nullable(),
		/** Why it cannot be read as it is. Null for a page, section, feed or file. */
		reason: z.string().nullable(),
	}),
);

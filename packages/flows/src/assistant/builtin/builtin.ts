import { z } from "zod";
import { isAgentProfile, type Profile } from "../../agents";
import {
	type AgentHarnessName,
	agentNodeSchema,
	canMakeValue,
	type DeciderName,
	deciderNameSchema,
	type ModelAddress,
	nameSchema,
} from "../../nodes";

export const builtinAgentIds = [
	"builder",
	"improver",
	"explainer",
	"field-writer",
	"learner",
	"decider",
	"brief-writer",
] as const;
export const builtinAgentIdSchema = z.enum(builtinAgentIds);
export type BuiltinAgentId = z.infer<typeof builtinAgentIdSchema>;

export type BuiltinTakes = "agent-with-tools" | "either" | "model";

const agentFields = agentNodeSchema.shape;

export const builtinModelAnswerSchema = z.object({
	kind: z.literal("model"),
	profile: nameSchema.optional(),
	decider: deciderNameSchema.optional(),
	model: z.string().trim().min(1).max(200).optional(),
});
export type BuiltinModelAnswer = z.infer<typeof builtinModelAnswerSchema>;

export const builtinAnswerSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("agent"),
		profile: nameSchema.optional(),
		harness: agentFields.harness,
		model: agentFields.model,
		effort: agentFields.effort,
	}),
	builtinModelAnswerSchema,
]);
export type BuiltinAnswer = z.infer<typeof builtinAnswerSchema>;

export type BuiltinAgent = {
	id: BuiltinAgentId;
	name: string;
	job: string;
	startedBy: string;
	reads: string;
	proposes: string;
	never: string;
	takes: BuiltinTakes;
	limits: { turns?: number; usd?: number };
};

export const BUILTIN_AGENTS: readonly BuiltinAgent[] = [
	{
		id: "builder",
		name: "Builder",
		job: "Makes a flow from a sentence.",
		startedBy: '"Build with an agent" in the flow editor and on a new flow.',
		reads: "The flow you edit, the other flows and the files of one project.",
		proposes: "A new version of the flow. You apply it.",
		never: "Reads a secret, opens another project, starts a run.",
		takes: "agent-with-tools",
		limits: { turns: 40, usd: 2 },
	},
	{
		id: "improver",
		name: "Improver",
		job: "Finds what to change in a flow.",
		startedBy: '"Improve this flow" on a run, on Spend and on a project page.',
		reads: "The flows, runs, costs and changes of one project.",
		proposes: "A new version of the flow. You apply it.",
		never: "Reads a secret, opens another project, starts a run.",
		takes: "agent-with-tools",
		limits: { turns: 40, usd: 2 },
	},
	{
		id: "explainer",
		name: "Explainer",
		job: 'Answers "Ask why" on a run.',
		startedBy: '"Ask why" on a run, on Home and on your phone.',
		reads: "One run: its steps, what each cost, and where it stopped.",
		proposes: "Nothing. It gives one short answer.",
		never: "Reads another run or a secret. Changes anything.",
		takes: "either",
		limits: { turns: 15, usd: 0.5 },
	},
	{
		id: "field-writer",
		name: "Field writer",
		job: "Fills one field.",
		startedBy: '"Suggest …" under a field, and Cmd/Ctrl+I in a prompt.',
		reads: "The flow you edit. An agent also reads the files of the project.",
		proposes: "The text of one field, with a preview.",
		never: "Changes another field. Saves the flow.",
		takes: "either",
		limits: { turns: 15, usd: 0.5 },
	},
	{
		id: "learner",
		name: "Learner",
		job: "Proposes what to learn from a run.",
		startedBy:
			"A run that ends after a fix, a question to you or an answer with a note.",
		reads:
			"One run: its steps, what went wrong, what fixed it and your answers.",
		proposes: "At most five learnings. You keep or delete them.",
		never: "Reads a file or a secret. Keeps a learning.",
		takes: "either",
		limits: { turns: 10, usd: 0.25 },
	},
	{
		id: "decider",
		name: "Decider",
		job: "Picks an option in a run.",
		startedBy: "A Decision or a Value that a model decides.",
		reads: "The prompt of its node. Nothing else.",
		proposes: "Nothing. It picks one of the options you wrote.",
		never: "Reads the project. Calls a tool.",
		takes: "model",
		limits: {},
	},
	{
		id: "brief-writer",
		name: "Brief writer",
		job: "Writes what a Gate asks.",
		startedBy: "Every Gate, unless its author turns it off.",
		reads: "The question, the options and what the run did so far.",
		proposes: "Nothing. It writes the brief and how urgent it is.",
		never: "Answers the Gate. Calls a tool.",
		takes: "model",
		limits: {},
	},
];

export function builtinAgent(id: BuiltinAgentId): BuiltinAgent {
	return BUILTIN_AGENTS.find((agent) => agent.id === id) as BuiltinAgent;
}

export function builtinAnswerProblem(
	id: BuiltinAgentId,
	answer: BuiltinAnswer,
): string | null {
	const { name, takes } = builtinAgent(id);
	if (takes === "model" && answer.kind === "agent") {
		return `The ${name} gives one answer at a time. Choose a model for it, not an agent.`;
	}
	if (takes === "agent-with-tools" && answer.kind === "model") {
		return `The ${name} works in turns with Night Shift's tools. Choose an agent for it, not a model.`;
	}
	if (answer.kind === "agent") {
		const complete =
			answer.profile !== undefined ||
			(answer.harness !== undefined && answer.model !== undefined);
		return complete ? null : "Choose a profile, or a harness and a model.";
	}
	return answer.profile !== undefined || answer.decider !== undefined
		? null
		: "Choose a model profile, or a model.";
}

export const builtinAnswersSchema = z
	.object(
		Object.fromEntries(
			builtinAgentIds.map((id) => [id, builtinAnswerSchema.optional()]),
		) as Record<BuiltinAgentId, z.ZodOptional<typeof builtinAnswerSchema>>,
	)
	.strict()
	.superRefine((answers, ctx) => {
		for (const id of builtinAgentIds) {
			const answer = answers[id];
			if (!answer) continue;
			const problem = builtinAnswerProblem(id, answer);
			if (problem)
				ctx.addIssue({ code: "custom", message: problem, path: [id] });
		}
	});
export type BuiltinAnswers = z.infer<typeof builtinAnswersSchema>;

export const agentEntryIds = [
	"run.why",
	"run.improve",
	"spend.saving",
	"flow.improve",
	"flow.move",
	"flow.build",
	"field.suggest",
] as const;
export const agentEntryIdSchema = z.enum(agentEntryIds);
export type AgentEntryId = z.infer<typeof agentEntryIdSchema>;

export type AgentEntry = {
	agent: BuiltinAgentId;
	label: string;
};

export const AGENT_ENTRIES: Record<AgentEntryId, AgentEntry> = {
	"run.why": { agent: "explainer", label: "Ask why" },
	"run.improve": { agent: "improver", label: "Improve this flow" },
	"spend.saving": { agent: "improver", label: "Improve this flow" },
	"flow.improve": { agent: "improver", label: "Improve this flow" },
	"flow.move": { agent: "improver", label: "Improve this flow" },
	"flow.build": { agent: "builder", label: "Build with an agent" },
	"field.suggest": { agent: "field-writer", label: "Suggest" },
};

export type ModelPick = {
	decider: DeciderName;
	model?: string;
	address?: ModelAddress;
};

export function builtinModel(
	answer: Extract<BuiltinAnswer, { kind: "model" }>,
	profiles: readonly Profile[],
	needs: { values: boolean },
): ModelPick | { problem: string } {
	let pick: ModelPick;
	if (answer.profile !== undefined) {
		const profile = profiles.find((item) => item.name === answer.profile);
		if (!profile || isAgentProfile(profile)) {
			return {
				problem: `There is no model profile "${answer.profile}" on this computer. Choose another model in Settings.`,
			};
		}
		pick = {
			decider: profile.decider,
			...(profile.model !== undefined ? { model: profile.model } : {}),
			...(profile.address !== undefined ? { address: profile.address } : {}),
		};
	} else if (answer.decider !== undefined) {
		pick = {
			decider: answer.decider,
			...(answer.model !== undefined ? { model: answer.model } : {}),
		};
	} else {
		return { problem: "Choose a model profile, or a model." };
	}
	if (needs.values && !canMakeValue(pick.decider)) {
		return {
			problem:
				"This model only picks an option. It cannot write an answer. Choose another model in Settings.",
		};
	}
	return pick;
}

export const entrySavingSchema = z.object({
	kind: z.enum(["unfinished", "nothing", "costly"]),
	step: z.string().trim().min(1).max(200).optional(),
});
export type EntrySaving = z.infer<typeof entrySavingSchema>;

export const entryMoveKinds = [
	"edge",
	"loopLimit",
	"setup",
	"unsure",
	"sameAnswer",
	"notes",
	"noAnswer",
	"sameQuestion",
	"wait",
	"loop",
	"endsRuns",
	"guard",
	"stalled",
	"late",
	"rate",
	"nothing",
] as const;

export const entryMoveSchema = z.object({
	kind: z.enum(entryMoveKinds),
	step: z.string().trim().min(1).max(200).optional(),
});
export type EntryMove = z.infer<typeof entryMoveSchema>;

function moveOpening(move: EntryMove): string {
	const at = move.step ? ` at the step ${move.step}` : "";
	const asks: Record<EntryMove["kind"], string> = {
		edge: `This run stopped${at}: no edge leaves it on the outcome it ended on. Propose where that outcome should go: try again, ask a person, or end the run.`,
		loopLimit: `This run stopped when a loop${at} ran out of rounds. Find why the loop kept going, and propose a change so it ends sooner.`,
		setup:
			"This run could not do its work because of the setup. Find what went wrong, and tell me what to check. Propose no change to the flow.",
		unsure: `The model that decides${at} is seldom sure of its choice. Propose clearer options, or a rule for the common case.`,
		sameAnswer: `A person gives the same answer${at} almost every time. Propose a change so the flow goes on with that answer unless a person objects.`,
		notes: `A person sends the work back${at} with a note. Read the notes in this run, and propose instructions for the step before it, so it gets the work right the first time.`,
		noAnswer: `Nobody answers the Gate${at}: its deadline chooses, or the run ends while it waits. Propose a rule or a model that makes this choice, or a flow without the Gate.`,
		sameQuestion: `The agent${at} gets the same prompt in run after run, and ends on the same outcome. Propose how to put what changes into its prompt, and a rule that skips what did not change. Do not use an earlier outcome again without a new check.`,
		wait: `Runs of this flow wait for a person most of their time${at}. Propose a deadline, or a change so the flow asks less often.`,
		loop: `This run went back${at} more than once. Find whether the extra rounds are needed, and propose a change so it gets the work right in fewer rounds.`,
		endsRuns: `Runs end${at} without finishing. Find why, and propose a change to the flow so runs like this one finish.`,
		guard:
			"Night Shift stopped this run at one of its limits. Find what made it run so long, and propose a change to the flow.",
		stalled: `The agent${at} showed no activity, and its step stopped. Propose smaller steps, or clearer instructions.`,
		late: "Scheduled runs of this flow start late. Tell me what to check. Propose no change to the flow.",
		rate: "Few runs of this flow are rated. Propose what a good result looks like for this flow, in a few lines.",
		nothing:
			"Most runs of this flow find nothing to do. Propose a check that ends the flow before the agents start when there is no work.",
	};
	return asks[move.kind];
}

export function entryOpening(
	entry: AgentEntryId,
	context: { saving?: EntrySaving; move?: EntryMove } = {},
): string | null {
	switch (entry) {
		case "flow.move":
			return context.move ? moveOpening(context.move) : null;
		case "run.improve":
			return "Why did this run not finish? Propose a change to the flow that fixes it.";
		case "spend.saving": {
			const saving = context.saving;
			if (!saving) return null;
			if (saving.kind === "unfinished") {
				return "This run did not finish, so its cost bought nothing. Find why, and propose a change to the flow so runs like it finish.";
			}
			if (saving.kind === "nothing") {
				return "This run found nothing to do, and it still cost money. Propose a check that ends the flow before the agents start when there is no work.";
			}
			const step = saving.step
				? ` Most of the extra cost was in the step ${saving.step}.`
				: "";
			return `This run cost over twice a usual run of this flow.${step} Find what made it cost more, and propose a change to the flow that keeps the cost near a usual run.`;
		}
		default:
			return null;
	}
}

export type BuiltinStatus = {
	id: BuiltinAgentId;
	chosen: boolean;
	answers:
		| {
				kind: "agent";
				profile: string | null;
				harness: AgentHarnessName;
				model: string;
				effort?: string;
		  }
		| {
				kind: "model";
				profile?: string;
				decider: DeciderName;
				model?: string;
		  }
		| null;
	problem: string | null;
};

export type BuiltinCheck = {
	id: BuiltinAgentId;
	ok: boolean;
	ms: number;
	answers: BuiltinStatus["answers"];
	problem: string | null;
};

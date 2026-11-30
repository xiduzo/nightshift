import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { tanstackDecider } from "@nightshift/agents";
import type { Engine, SpaceEngine } from "@nightshift/engine";
import type { ConfigStores } from "@nightshift/engine/settings";
import { harnessLookup, type localHarnesses } from "./agents";
import {
	createAssistant,
	createLearner,
	recordingAssistant,
} from "./assistant";

type AssistantDeps = Parameters<typeof createAssistant>[0];

export function wireDaemonAssistant(
	deps: Pick<AssistantDeps, "clonePath" | "withoutFolder"> & {
		space: (at: { spaceId: string; personId: string }) => SpaceEngine;
		engine: Pick<Engine, "keepAnswerCost">;
		config: ConfigStores;
		harnesses: ReturnType<typeof localHarnesses>;
		decider: ReturnType<typeof tanstackDecider>;
		dataDir: string;
		personId: string;
	},
) {
	const { settings, cliTools, connections, profiles } = deps.config;
	const { decider, dataDir, engine } = deps;
	const assistantDeps: AssistantDeps = {
		profiles,
		settings,
		...harnessLookup(deps.harnesses, settings),
		clonePath: deps.clonePath,
		withoutFolder: deps.withoutFolder,
		space: deps.space,
		cliTools,
		connections,
		decide: async (input) =>
			decider.value
				? decider.value(input)
				: {
						kind: "error",
						errorKind: "harness",
						message: "This computer has no model that writes an answer.",
						costUsd: null,
					},
		decideOption: (input) => decider.decide(input),
		ownFolder: async () => {
			const folder = join(dataDir, "assistant");
			await mkdir(folder, { recursive: true });
			return folder;
		},
	};
	return {
		learner: (): ReturnType<typeof createLearner> =>
			createLearner({
				...assistantDeps,
				keep: (cost) => engine.keepAnswerCost(cost),
				personId: deps.personId,
			}),
		withCosts: () =>
			recordingAssistant(createAssistant(assistantDeps), {
				keep: (cost) => engine.keepAnswerCost(cost),
				projectOfRun: async (runId, at) =>
					(await deps.space(at).getRun(runId)).projectId,
			}),
	};
}

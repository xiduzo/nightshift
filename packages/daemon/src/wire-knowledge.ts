import {
	createKnowledgeFolderLocks,
	createOllama,
	createSpaceArchive,
	type Knowledge,
	measuredMeaning,
	transcriptLines,
	wireKnowledge,
} from "@nightshift/engine";
import {
	type ConfigStores,
	reachesPrivateNetwork,
} from "@nightshift/engine/settings";
import type { DaemonEnv, HotRegistry, HotSlots } from "./runtime";

type KnowledgeDeps = Parameters<typeof wireKnowledge>[0];
type FollowRunsDeps = Parameters<Knowledge["followRuns"]>[0];

export async function wireDaemonKnowledge(deps: {
	env: DaemonEnv;
	slots: Pick<HotSlots<HotRegistry>, "keep" | "replace">;
	db: KnowledgeDeps["db"];
	dataDir: string;
	documents: KnowledgeDeps["documents"];
	access: KnowledgeDeps["access"];
	device: KnowledgeDeps["device"];
	usage: KnowledgeDeps["usage"];
	settings: ConfigStores["settings"];
	secrets: ConfigStores["connections"];
	learningsChanged: (spaceId: string, projectId: string) => Promise<void>;
	flows: KnowledgeDeps["flows"];
}) {
	const { env, slots, dataDir, settings, secrets } = deps;
	const ollama = await slots.replace(
		"nightshiftOllama",
		() =>
			createOllama({
				dataDir,
				settings,
				secrets,
				env: { ...process.env, ...env },
			}),
		(before) => before.stop(),
	);
	const archive = createSpaceArchive(dataDir);
	const folderLocks = await slots.keep(
		"nightshiftKnowledgeFolderLocks",
		createKnowledgeFolderLocks,
	);
	const knowledge = await slots.replace(
		"nightshiftKnowledge",
		() => {
			return wireKnowledge({
				db: deps.db,
				access: deps.access,
				dataDir,
				documents: deps.documents,
				archive,
				folderLocks,
				device: deps.device,
				usage: deps.usage,
				meaning: () => measuredMeaning(ollama.meaning()),
				privateNetwork: () => reachesPrivateNetwork(settings.current()),
				secret: (name) => secrets.secret(name),
				notifications: {
					learningsChanged: (spaceId, projectId) =>
						deps.learningsChanged(spaceId, projectId),
				},
				flows: deps.flows,
			});
		},
		(before) => before.close(),
	);
	return { ollama, archive, knowledge };
}

export async function followRunLearnings(deps: {
	slots: Pick<HotSlots<HotRegistry>, "replace">;
	runs: FollowRunsDeps["runs"];
	compareNotes: FollowRunsDeps["compareNotes"];
	knowledge: Pick<Knowledge, "followRuns">;
	learner: () => FollowRunsDeps["learn"];
}) {
	await deps.slots.replace(
		"nightshiftRunLearnings",
		() => {
			const learnings = deps.knowledge.followRuns({
				runs: deps.runs,
				learn: deps.learner(),
				compareNotes: deps.compareNotes,
				lines: transcriptLines,
			});
			return { stop: learnings.follow() };
		},
		(before) => before.stop(),
	);
}

import { realpath } from "node:fs/promises";
import { harnessNoun } from "@nightshift/agents/harness-facts";
import type {
	AgentSessionInput,
	SessionContribution,
} from "@nightshift/agents/types";
import { foldContributions } from "@nightshift/agents/types";

import type { ArtifactStore } from "../artifacts";
import type { DeviceConnections, LocalDeviceDeps } from "./local-deps";
import { PAGE_READER_NAMES } from "./scrubbed";
import { stepMark } from "./step-mark";
import { stepSecrets } from "./step-secrets";
import type {
	OfferedSessionInput,
	SessionEvent,
	SessionInput,
	StepKnowledge,
} from "./types";
import { cliToolsInstruction } from "./words";

function answerFilesInstruction(paths: readonly string[]): string {
	return [
		"The person added files to their answers in this run. Read the ones your task needs:",
		...paths.map((path) => `- ${path}`),
	].join("\n");
}

function keepArtifact(
	store: Pick<ArtifactStore, "save">,
	step: { runId: string; stepId: string },
	cwd: string,
): NonNullable<AgentSessionInput["saveArtifact"]> {
	return async (file) => {
		const artifact = await store.save({ ...step, cwd, ...file });
		return `Kept "${artifact.title}" as an artifact of this run.`;
	};
}

export function localSession(
	deps: LocalDeviceDeps,
	connections: DeviceConnections,
) {
	const { cliTools, harnesses } = deps;
	const live = new Map<string, number>();
	const folderOf = (cwd: string) => realpath(cwd).catch(() => cwd);
	return {
		session,
		sessionIn: async (cwd: string) => live.has(await folderOf(cwd)),
	};

	async function* session(
		input: SessionInput | OfferedSessionInput,
	): AsyncGenerator<SessionEvent> {
		const folder = await folderOf(input.cwd);
		live.set(folder, (live.get(folder) ?? 0) + 1);
		try {
			yield* sessionOf(input);
		} finally {
			const left = (live.get(folder) ?? 1) - 1;
			if (left > 0) live.set(folder, left);
			else live.delete(folder);
		}
	}

	async function* sessionOf(
		input: SessionInput | OfferedSessionInput,
	): AsyncGenerator<SessionEvent> {
		if ("offered" in input) {
			yield {
				type: "refused",
				message: `This device runs the profile "${input.offered.profile}" only through an Offer.`,
			};
			return;
		}
		const {
			harness: name,
			connections: _connections,
			clis,
			artifacts,
			knowledge: _knowledge,
			knowledgeOnly: _knowledgeOnly,
			files,
			underOffer,
			run,
			...rest
		} = input;
		const secrets = stepSecrets(connections, run, underOffer);
		const { use } = secrets;
		const harness = harnesses.get(name, use);
		if (!harness) {
			yield {
				type: "refused",
				message: `No ${harnessNoun(name)} is added. Add it under Agents.`,
			};
			return;
		}
		const mcp = await secrets.servers(input.connections);
		if (!mcp.ok) {
			yield { type: "refused", message: mcp.message };
			return;
		}
		const runsCommands = input.permissionMode !== "plan";
		const withClis = runsCommands && clis !== undefined && clis.length > 0;
		const tools =
			withClis && deps.toolLaunchers
				? await deps.toolLaunchers.prepare(clis, use)
				: null;
		if (tools && !tools.ok) {
			yield { type: "refused", message: tools.message };
			return;
		}
		let known: Awaited<ReturnType<StepKnowledge["forSession"]>> | null = null;
		try {
			const guide =
				!input.resumeSessionId && withClis && cliTools
					? cliToolsInstruction(await cliTools.guides(clis))
					: "";
			const guarded = deps.toolLaunchers?.guarded() ?? [];
			known = deps.knowledge
				? await deps.knowledge.forSession(
						input,
						artifacts
							? { runId: artifacts.runId, stepId: artifacts.stepId }
							: {},
					)
				: null;
			const added = artifacts
				? deps.sessionEnv?.({ harness: name, ...artifacts })
				: undefined;
			const answers =
				artifacts && deps.artifacts && files && files.length > 0
					? await deps.artifacts.answerFolder(artifacts.runId, files)
					: null;
			const contributions: SessionContribution[] = [
				...(artifacts ? [{ env: stepMark(artifacts) }] : []),
				...(added ? [{ env: added.env }] : []),
				...(known ? [known.contribution] : []),
				...(answers
					? [
							{
								addDirs: [answers.dir],
								afterPrompt: answerFilesInstruction(answers.paths),
							},
						]
					: []),
				...(guide ? [{ afterPrompt: guide }] : []),
				...(tools?.env ? [{ env: tools.env }] : []),
			];
			yield { type: "ready", harness: name };
			const run = harness.run({
				...rest,
				...foldContributions(rest, contributions),
				...(clis && clis.length > 0 ? { clis } : {}),
				...(Object.keys(mcp.servers).length > 0
					? { mcpServers: mcp.servers }
					: {}),
				...(artifacts && deps.artifacts
					? {
							saveArtifact: keepArtifact(deps.artifacts, artifacts, rest.cwd),
						}
					: {}),
				...(tools?.toolsPath ? { toolsPath: tools.toolsPath } : {}),
				...(added?.config && Object.keys(added.config).length > 0
					? { harnessConfig: added.config }
					: {}),
				scrubEnv: [...guarded, ...PAGE_READER_NAMES],
			});
			const events = known ? known.events(run) : run;
			secrets.add(tools?.values);
			secrets.add(added?.values);
			secrets.add(
				await harness.secretValues?.().catch((error) => {
					console.warn("The agent's secrets were not read:", error);
					return [];
				}),
			);
			secrets.add(
				await deps.secretValues?.(use).catch((error) => {
					console.warn("The saved secrets were not read:", error);
					return [];
				}),
			);
			yield* secrets.hideSession(events);
		} finally {
			await tools?.cleanup();
			await known?.done();
		}
	}
}

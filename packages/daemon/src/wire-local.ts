import { tanstackDecider } from "@nightshift/agents";
import {
	createArtifactStore,
	type createOllama,
	createRunFolders,
	createStepMarks,
	localDevice,
} from "@nightshift/engine";
import { wireSetup } from "@nightshift/engine/projects";
import {
	type ConfigStores,
	reachesPrivateNetwork,
} from "@nightshift/engine/settings";
import {
	type BuiltinAnswer,
	builtinModel,
	type ModelPick,
} from "@nightshift/flows";
import type { Telemetry } from "@nightshift/telemetry";
import { localHarnesses } from "./agents";

type LocalDeviceDeps = Parameters<typeof localDevice>[0];
type Ollama = Awaited<ReturnType<typeof createOllama>>;

export function wireLocalDevice(
	deps: Pick<
		LocalDeviceDeps,
		"id" | "name" | "toolLaunchers" | "clonePath" | "knowledge"
	> & {
		keptWorkGone: NonNullable<LocalDeviceDeps["keptWorkGone"]>;
		config: ConfigStores;
		computerAccess: Parameters<typeof wireSetup>[0]["computerAccess"];
		dataDir: string;
		piAcp: string[] | undefined;
		telemetry: Pick<Telemetry, "sessionEnv">;
		ollama: Pick<Ollama, "endpoint">;
	},
) {
	const { settings, connections, cliTools, profiles } = deps.config;
	const { ollama, dataDir } = deps;
	const harnesses = localHarnesses({
		settings,
		connections,
		piAcp: deps.piAcp,
	});
	const decider = tanstackDecider({
		secret: (name, run) => connections.secret(name, run ? { run } : undefined),
		ollama: () => {
			const at = ollama.endpoint();
			return { host: at.address, headers: at.headers };
		},
	});
	const stepMarks = createStepMarks();
	const local = localDevice({
		id: deps.id,
		name: deps.name,
		harnesses,
		stepMarks,
		decider,
		builtinModels: () => {
			const chosen = settings.current().builtinAgents;
			const pick = (
				answer: BuiltinAnswer | undefined,
				values: boolean,
			): ModelPick | undefined => {
				if (answer?.kind !== "model") return undefined;
				const model = builtinModel(answer, profiles.list(), { values });
				return "problem" in model ? undefined : model;
			};
			const own = pick(chosen.decider, false);
			const briefWriter = pick(chosen["brief-writer"], true);
			return {
				...(own ? { decider: own } : {}),
				...(briefWriter ? { briefWriter } : {}),
			};
		},
		connections,
		cliTools,
		profiles,
		checkProject: wireSetup({ computerAccess: deps.computerAccess }),
		toolLaunchers: deps.toolLaunchers,
		clonePath: deps.clonePath,
		keptWorkGone: deps.keptWorkGone,
		runFolders: createRunFolders(dataDir),
		artifacts: createArtifactStore(dataDir),
		knowledge: deps.knowledge,
		snapshots: true,
		sessionEnv: (session) => deps.telemetry.sessionEnv(session),
		secretValues: async (use) => [
			...(await connections.secretValues(use)),
			...ollama.endpoint().secretValues,
		],
		privateNetwork: () => reachesPrivateNetwork(settings.current()),
	});
	return { harnesses, decider, local, stepMarks };
}

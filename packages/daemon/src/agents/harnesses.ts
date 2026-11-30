import {
	type AgentHarness,
	acpHarness,
	checkCli,
	checkCustomAgent,
	checkHarness,
	claudeCodeHarness,
	codexHarness,
	customAcpHarness,
	grokBuildHarness,
	type HarnessName,
	harnessFacts,
	harnessModels,
	opencodeHarness,
	pathPrograms,
	testMcpServer,
} from "@nightshift/agents";
import { findProgram } from "@nightshift/agents/types";
import type { Context } from "@nightshift/api/context";
import {
	type Harnesses,
	type SecretUse,
	unreachableNote,
} from "@nightshift/engine";
import {
	type ConnectionStore,
	HARNESS_BIN,
	type SettingsStore,
} from "@nightshift/engine/settings";
import {
	type AgentHarnessName,
	type CustomHarnessName,
	isCustomHarness,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

function perSession(
	name: HarnessName,
	build: () => AgentHarness,
): AgentHarness {
	return { name, ...harnessFacts(name), run: (input) => build().run(input) };
}

export function localHarnesses(deps: {
	settings: Pick<SettingsStore, "current">;
	connections: Pick<ConnectionStore, "expandEnv">;
	piAcp?: string[];
}): Harnesses {
	const { settings, connections, piAcp } = deps;
	const built = {
		"claude-code": perSession("claude-code", () =>
			claudeCodeHarness({
				claudeExecutable: settings.current().claudeBin,
			}),
		),
		opencode: perSession("opencode", () =>
			opencodeHarness({
				opencodeExecutable: settings.current().opencodeBin,
			}),
		),
		codex: perSession("codex", () =>
			codexHarness({
				codexExecutable: settings.current().codexBin,
			}),
		),
		"grok-build": perSession("grok-build", () =>
			grokBuildHarness({ grokExecutable: settings.current().grokBin }),
		),
		copilot: perSession("copilot", () =>
			acpHarness("copilot", { executable: settings.current().copilotBin }),
		),
		gemini: perSession("gemini", () =>
			acpHarness("gemini", { executable: settings.current().geminiBin }),
		),
		cursor: perSession("cursor", () =>
			acpHarness("cursor", { executable: settings.current().cursorBin }),
		),
		pi: perSession("pi", () =>
			acpHarness("pi", {
				executable: settings.current().piBin,
				...(piAcp ? { piAcp } : {}),
			}),
		),
	} satisfies Record<HarnessName, AgentHarness>;

	const customAgent = (
		name: CustomHarnessName,
		use?: SecretUse,
	): AgentHarness | undefined => {
		const agent = settings
			.current()
			.customAgents.find((a) => `acp:${a.slug}` === name);
		if (!agent) return undefined;
		let expanding: ReturnType<ConnectionStore["expandEnv"]> | null = null;
		const expanded = () => {
			expanding ??= connections.expandEnv(agent.env, use);
			return expanding;
		};
		const harness = customAcpHarness(agent, {
			env: async () => {
				const env = await expanded();
				if (env.ok) return env.env;
				const [noun, isNot, it] =
					env.missing.length === 1
						? ["secret", "it is", "it"]
						: ["secrets", "they are", "them"];
				throw new Refusal(
					"conflict",
					`${agent.label} needs the ${noun} ${env.missing.join(", ")}, but ${isNot} not saved. Save ${it} on the Secrets page, or remove the reference.${unreachableNote(env)}`,
				);
			},
		});
		return {
			...harness,
			secretValues: async () => {
				const env = await expanded();
				return env.ok ? env.values : [];
			},
		};
	};

	return {
		get: (name, use) => {
			if (isCustomHarness(name)) return customAgent(name, use);
			return settings.current().harnesses.includes(name)
				? built[name]
				: undefined;
		},
		names: () => {
			const { harnesses, customAgents } = settings.current();
			return [
				...(Object.keys(built) as HarnessName[]).filter((name) =>
					harnesses.includes(name),
				),
				...customAgents.map((a) => `acp:${a.slug}` as const),
			];
		},
	};
}

export function harnessLookup(
	harnesses: Harnesses,
	settings: Pick<SettingsStore, "current">,
	which: (program: string) => string | null = (program) => findProgram(program),
): {
	harnessFor: (name: AgentHarnessName) => AgentHarness | undefined;
	installed: (name: AgentHarnessName) => boolean;
} {
	return {
		harnessFor: (name) => harnesses.get(name),
		installed: (name) => {
			if (isCustomHarness(name)) {
				const agent = settings
					.current()
					.customAgents.find((a) => `acp:${a.slug}` === name);
				return agent !== undefined && which(agent.command) !== null;
			}
			return which(String(settings.current()[HARNESS_BIN[name]])) !== null;
		},
	};
}

export function programChecks(): Context["checks"] {
	return {
		harness: checkHarness,
		customAgent: checkCustomAgent,
		cli: (name) => checkCli(name),
		programs: () => pathPrograms(),
		mcp: (config, redact) => testMcpServer(config, { redact }),
		models: harnessModels,
	};
}

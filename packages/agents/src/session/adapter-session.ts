import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { Refusal } from "@nightshift/refusal";
import { type AnyTextAdapter, chat, type ReasoningOption } from "@tanstack/ai";
import {
	defineSandbox,
	defineWorkspace,
	localSource,
	mcpSkill,
	type SandboxPolicy,
	type SandboxProvider,
	withSandbox,
} from "@tanstack/ai-sandbox";
import { localProcessSandbox } from "@tanstack/ai-sandbox-local-process";
import {
	type AgentEvent,
	type AgentSessionInput,
	type BridgedTool,
	type Effort,
	type McpServerConfig,
	shellQuoteAlways,
} from "../port";
import { readsOnly } from "../tools";
import {
	agentProcessesEnded,
	type SessionProcesses,
	sessionProcesses,
} from "./agent-processes";
import { ARTIFACT_INSTRUCTION, saveArtifactTool } from "./artifact-tool";
import type { HarnessProfile } from "./harness-profile";
import { streamSession } from "./session-stream";
import { removeGitLockOfAnEarlierBoot } from "./stale-git-lock";
import { stepReportSetup } from "./step-report-prompt";
import { reportStepTool } from "./step-report-tool";
import { withSharedToolBridge } from "./tool-bridge";
import { createTranslator, type Translator } from "./translate";

export type SessionTool = NonNullable<
	Parameters<typeof chat>[0]["tools"]
>[number];

export type HarnessSpec = {
	profile: HarnessProfile;
	report: "by-mode" | "tool" | "text";
	reasoning?: (model: string, effort: Effort) => ReasoningOption | undefined;
	mcpAsSkills?: boolean;
	resumeIsSilent?: boolean;
	scrubEnv?: string[];
	shellEnvFile?: string;
};

export type SessionReport = {
	prompt: string;
	instructions?: string;
	tools: SessionTool[];
	allowedTools: string[] | undefined;
};

export type AdapterSetup = {
	adapter: AnyTextAdapter;
	wrapProvider?: (provider: SandboxProvider) => SandboxProvider;
	policy?: SandboxPolicy;
	cleanup?: () => Promise<void>;
	withoutEnv?: readonly string[];
};

export const OTLP_HEADER_VARIABLES: readonly string[] = [
	"OTEL_EXPORTER_OTLP_HEADERS",
	"OTEL_EXPORTER_OTLP_TRACES_HEADERS",
	"OTEL_EXPORTER_OTLP_METRICS_HEADERS",
	"OTEL_EXPORTER_OTLP_LOGS_HEADERS",
];

function inputWithout<T extends Pick<AgentSessionInput, "env">>(
	input: T,
	names: readonly string[] | undefined,
): T {
	if (!input.env || !names || names.length === 0) return input;
	const env = { ...input.env };
	for (const name of names) delete env[name];
	return { ...input, env };
}

export function sessionReport(
	input: Pick<
		AgentSessionInput,
		| "prompt"
		| "stepReport"
		| "permissionMode"
		| "saveArtifact"
		| "tools"
		| "toolsInstruction"
		| "instructions"
	>,
	spec: Pick<HarnessSpec, "report" | "profile">,
	allowedTools?: string[],
): SessionReport {
	const own = withArtifactTool(input, spec, allowedTools);
	const extra = sessionTools(input, spec);
	const instructions =
		extra.length > 0 && input.toolsInstruction
			? input.toolsInstruction
			: input.instructions;
	const told = { ...own, ...(instructions ? { instructions } : {}) };
	if (extra.length === 0) return told;
	const ids = extra.flatMap((tool) => {
		const id = spec.profile.bridgedToolId?.(tool.name);
		return id ? [id] : [];
	});
	return {
		...told,
		tools: [...own.tools, ...extra],
		allowedTools:
			ids.length > 0
				? [...new Set([...(own.allowedTools ?? []), ...ids])]
				: own.allowedTools,
	};
}

function sessionTools(
	input: Pick<AgentSessionInput, "tools" | "permissionMode">,
	spec: Pick<HarnessSpec, "report">,
): readonly BridgedTool[] {
	const tools = input.tools ?? [];
	if (spec.report === "text") return [];
	return effectiveMode(input, spec) === "plan"
		? tools.filter(readsOnly)
		: tools;
}

function effectiveMode(
	input: Pick<AgentSessionInput, "permissionMode">,
	spec: Pick<HarnessSpec, "report">,
): AgentSessionInput["permissionMode"] {
	return spec.report === "by-mode"
		? input.permissionMode
		: spec.report === "tool"
			? "default"
			: "plan";
}

function withArtifactTool(
	input: Pick<
		AgentSessionInput,
		"prompt" | "stepReport" | "permissionMode" | "saveArtifact"
	>,
	spec: Pick<HarnessSpec, "report" | "profile">,
	allowedTools?: string[],
): SessionReport {
	const permissionMode = effectiveMode(input, spec);
	const report = stepReportSetup(
		{ ...input, permissionMode },
		allowedTools,
		spec.profile.reportToolId,
	);
	const tools: SessionTool[] = report.withTool
		? [reportStepTool(input.stepReport)]
		: [];
	if (!input.saveArtifact || permissionMode === "plan") {
		return { prompt: report.prompt, tools, allowedTools: report.allowedTools };
	}
	const artifactId = spec.profile.artifactToolId;
	return {
		prompt: `${report.prompt}\n\n${ARTIFACT_INSTRUCTION}`,
		tools: [...tools, saveArtifactTool(input.saveArtifact)],
		allowedTools:
			artifactId && report.allowedTools
				? [...new Set([...report.allowedTools, artifactId])]
				: artifactId
					? [artifactId]
					: report.allowedTools,
	};
}

function mcpSkills(
	skill: typeof mcpSkill,
	mcpServers: Record<string, McpServerConfig> = {},
): ReturnType<typeof mcpSkill>[] | string {
	const commands = Object.entries(mcpServers)
		.filter(([, server]) => !("url" in server))
		.map(([name]) => name);
	if (commands.length > 0) {
		return `This harness can use connections with a URL only. Remove ${commands.join(", ")} from the node, or run it on another harness.`;
	}
	return Object.entries(mcpServers).map(([name, server]) =>
		skill(name, "url" in server ? { ...server } : {}),
	);
}

export type SessionEnvironment = {
	env: Record<string, string>;
	scrubEnv: string[];
	cleanup: () => Promise<void>;
};

export async function sessionEnvironment(
	input: Pick<AgentSessionInput, "env" | "scrubEnv" | "toolsPath">,
	spec: Pick<HarnessSpec, "scrubEnv" | "shellEnvFile">,
	base: Readonly<Record<string, string | undefined>> = process.env,
): Promise<SessionEnvironment> {
	const env: Record<string, string> = { ...input.env };
	let cleanup = async () => {};
	const tools = input.toolsPath;
	if (tools) {
		env.PATH = [tools, env.PATH ?? base.PATH ?? ""]
			.filter(Boolean)
			.join(delimiter);
		const variable = spec.shellEnvFile;
		if (variable) {
			const dir = await mkdtemp(join(tmpdir(), "nightshift-shell-"));
			const file = join(dir, "env.sh");
			const own = env[variable] ?? base[variable];
			await writeFile(
				file,
				[
					"# Night Shift: the CLI tools of this step come first.",
					...(own ? [`. ${shellQuoteAlways(own)}`] : []),
					`export PATH=${shellQuoteAlways(tools)}:"$PATH"`,
					"",
				].join("\n"),
				{ mode: 0o600 },
			);
			env[variable] = file;
			cleanup = () => rm(dir, { recursive: true, force: true });
		}
	}
	const scrubEnv = [
		...new Set([...(spec.scrubEnv ?? []), ...(input.scrubEnv ?? [])]),
	].filter((name) => !(name in env));
	return { env, scrubEnv, cleanup };
}

export function withSessionEnv(
	provider: SandboxProvider,
	env: Record<string, string>,
): SandboxProvider {
	const apply = async <
		H extends { env: { set(vars: Record<string, string>): Promise<void> } },
	>(
		handle: H,
	): Promise<H> => {
		await handle.env.set(env);
		return handle;
	};
	return {
		name: provider.name,
		capabilities: () => provider.capabilities(),
		create: async (input) => apply(await provider.create(input)),
		resume: async (input) => {
			const handle = await provider.resume(input);
			return handle ? apply(handle) : null;
		},
		destroy: (input) => provider.destroy(input),
	};
}

export function harnessSession(options: {
	input: AgentSessionInput;
	spec: HarnessSpec;
	adapter: (report: SessionReport) => AdapterSetup | Promise<AdapterSetup>;
	allowedTools?: string[];
	abortGraceMs?: number;
}): AsyncGenerator<AgentEvent> {
	const { input, spec } = options;
	const translator = createTranslator({
		fallbackSessionId: input.resumeSessionId ?? randomUUID(),
		stepReport: input.stepReport ?? false,
		profile: spec.profile,
		resumed: input.resumeSessionId !== undefined,
		...(spec.resumeIsSilent && input.resumeSessionId
			? { knownSessionId: input.resumeSessionId }
			: {}),
	});
	let cleanup = async () => {};
	let cleanupEnv = async () => {};
	const processes = sessionProcesses(input.cwd, options.abortGraceMs);
	return runAdapterSession({
		signal: input.signal,
		translator,
		processes,
		start: async function* (abortController) {
			await agentProcessesEnded(input.cwd);
			await removeGitLockOfAnEarlierBoot(input.cwd);
			const skills = spec.mcpAsSkills
				? mcpSkills(mcpSkill, input.mcpServers)
				: [];
			if (typeof skills === "string") throw new Refusal("invalid", skills);
			const report = sessionReport(input, spec, options.allowedTools);
			const setup = await options.adapter(report);
			cleanup = setup.cleanup ?? cleanup;
			const environment = await sessionEnvironment(
				inputWithout(input, setup.withoutEnv),
				spec,
			);
			cleanupEnv = environment.cleanup;

			const reasoning = input.effort
				? spec.reasoning?.(input.model, input.effort)
				: undefined;
			const id = `nightshift-${randomUUID()}`;
			const provider = processes.watch(
				localProcessSandbox({
					dir: input.cwd,
					removeOnDestroy: false,
					passEnv: Object.keys(process.env),
					...(environment.scrubEnv.length > 0
						? { scrubEnv: environment.scrubEnv }
						: {}),
				}),
			);
			const wrapped = setup.wrapProvider?.(provider) ?? provider;
			const sandbox = defineSandbox({
				id,
				provider:
					Object.keys(environment.env).length > 0
						? withSessionEnv(wrapped, environment.env)
						: wrapped,
				fileEvents: false,
				workspace: defineWorkspace({
					source: localSource(input.cwd),
					root: ".",
					...(skills.length > 0 ? { skills } : {}),
				}),
				lifecycle: { reuse: "none", destroyOnComplete: true },
				...(setup.policy ? { policy: setup.policy } : {}),
			});

			yield* chat({
				adapter: setup.adapter,
				threadId: id,
				messages: [{ role: "user", content: report.prompt }],
				...(report.instructions
					? { systemPrompts: [report.instructions] }
					: {}),
				...(report.tools.length > 0 ? { tools: report.tools } : {}),
				...(input.resumeSessionId
					? { modelOptions: { sessionId: input.resumeSessionId } }
					: {}),
				...(reasoning ? { reasoning } : {}),
				middleware: [withSandbox(sandbox), withSharedToolBridge],
				abortController,
				debug: providerTap(translator),
			}) as AsyncIterable<unknown>;
		},
		...(options.abortGraceMs !== undefined
			? { abortGraceMs: options.abortGraceMs }
			: {}),
		cleanup: async () => {
			await cleanup();
			await cleanupEnv();
			await removeProjectionMarkers(input.cwd);
		},
	});
}

export function providerTap(translator: Translator) {
	const ignore = () => {};
	return {
		logger: {
			debug: (_message: string, meta?: Record<string, unknown>) => {
				if (meta && "chunk" in meta) translator.observeSdk(meta.chunk);
			},
			info: ignore,
			warn: ignore,
			error: ignore,
		},
		provider: true,
		output: false,
		middleware: false,
		tools: false,
		agentLoop: false,
		config: false,
		errors: false,
		request: false,
		sandbox: false,
	};
}

export async function* runAdapterSession(options: {
	signal: AbortSignal;
	translator: Translator;
	processes: SessionProcesses;
	start: (abortController: AbortController) => AsyncIterable<unknown>;
	abortGraceMs?: number;
	cleanup?: () => Promise<void>;
}): AsyncGenerator<AgentEvent> {
	const { signal, translator, processes } = options;
	const abortController = new AbortController();
	const stopped = new AbortController();
	const forwardAbort = () => {
		const abort = () => {
			abortController.abort(signal.reason);
			stopped.abort(signal.reason);
		};
		const treeKnown = processes.stop();
		if (treeKnown) void treeKnown.then(abort, abort);
		else abort();
	};
	if (signal.aborted) forwardAbort();
	else signal.addEventListener("abort", forwardAbort, { once: true });

	async function* chunks(): AsyncGenerator<unknown> {
		yield* options.start(abortController);
	}

	let ended = false;
	try {
		for await (const event of streamSession({
			chunks: chunks(),
			translator,
			signal: stopped.signal,
			...(options.abortGraceMs !== undefined
				? { abortGraceMs: options.abortGraceMs }
				: {}),
		})) {
			if (event.type === "finished" || event.type === "error") {
				ended = true;
				await processes.end(event.type === "finished" ? "finished" : "failed");
			}
			yield event;
		}
	} finally {
		signal.removeEventListener("abort", forwardAbort);
		if (!ended) {
			await processes.stop();
			abortController.abort();
			await processes.end("failed");
		}
		await options.cleanup?.().catch(() => {});
	}
}

const PROJECTION_MARKER_PREFIX = ".tanstack-projected-";

export async function removeProjectionMarkers(dir: string): Promise<void> {
	try {
		const entries = await readdir(dir);
		await Promise.all(
			entries
				.filter((name) => name.startsWith(PROJECTION_MARKER_PREFIX))
				.map((name) => rm(join(dir, name), { force: true })),
		);
	} catch {}
}

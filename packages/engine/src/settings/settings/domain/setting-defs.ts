import {
	type BuiltinAnswers,
	builtinAnswersSchema,
	type CustomAgent,
	customAgentSchema,
	DEFAULT_POLICY,
	type DeciderName,
	deciderNameSchema,
	HARNESS_CATALOG,
	type HarnessName,
	harnessNameSchema,
	permissionModeSchema,
} from "@nightshift/flows";
import { z } from "zod";
import { int, list, ollamaHostAddress, onOff, text } from "./env-values";
import { hostAddressSchema, isHttpAddress } from "./host-address";

export type GroundDefaults = { embeddingModel: string };

export type Def<T> = {
	schema: z.ZodType<T>;
	env?: string;
	fromEnv?: (raw: string) => T | undefined;
} & ({ default: T } | { fromGround: (ground: GroundDefaults) => T });

const positiveMinutes = z.number().positive().max(10_080);

export const telemetryProtocolSchema = z.enum(["http/protobuf", "http/json"]);
export type TelemetryProtocol = z.infer<typeof telemetryProtocolSchema>;

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const telemetryHeadersSchema = z
	.record(
		z.string().regex(HEADER_NAME, "Use a header name such as Authorization."),
		z.string().trim().min(1, "A header needs a value.").max(4000),
	)
	.refine((headers) => Object.keys(headers).length <= 32, {
		message: "Use at most 32 headers.",
	});

const ollamaModeSchema = z.enum(["auto", "on", "off"]);
type OllamaMode = z.infer<typeof ollamaModeSchema>;

export const DEFS = {
	scheduler: {
		schema: z.boolean(),
		default: true,
		env: "NIGHTSHIFT_SCHEDULER",
		fromEnv: (raw: string) => raw.trim().toLowerCase() !== "off",
	} satisfies Def<boolean>,
	maxConcurrentRuns: {
		schema: z.number().int().min(1).max(16),
		default: 2,
		env: "NIGHTSHIFT_MAX_CONCURRENT_RUNS",
		fromEnv: int,
	} satisfies Def<number>,
	maxStepsPerRun: {
		schema: z.number().int().min(1).max(100_000),
		default: DEFAULT_POLICY.maxSteps,
		env: "NIGHTSHIFT_MAX_STEPS_PER_RUN",
		fromEnv: int,
	} satisfies Def<number>,
	usageLimitFirstWaitMinutes: {
		schema: positiveMinutes,
		default: DEFAULT_POLICY.usageLimitFirstWaitMinutes,
	} satisfies Def<number>,
	usageLimitMaxWaitMinutes: {
		schema: positiveMinutes,
		default: DEFAULT_POLICY.usageLimitMaxWaitMinutes,
	} satisfies Def<number>,
	networkGraceMinutes: {
		schema: positiveMinutes,
		default: DEFAULT_POLICY.networkGraceMinutes,
	} satisfies Def<number>,
	budgetUsd: {
		schema: z.number().positive().max(100_000).nullable(),
		default: DEFAULT_POLICY.budgetUsd,
	} satisfies Def<number | null>,
	maxTurns: {
		schema: z.number().int().min(1).max(100_000).nullable(),
		default: DEFAULT_POLICY.maxTurns,
	} satisfies Def<number | null>,
	idleMinutes: {
		schema: positiveMinutes,
		default: DEFAULT_POLICY.idleMinutes,
	} satisfies Def<number>,
	resumeInterruptedRuns: {
		schema: z.boolean(),
		default: DEFAULT_POLICY.resumeInterruptedRuns,
		env: "NIGHTSHIFT_RESUME_INTERRUPTED_RUNS",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	cleanUpRuns: {
		schema: z.boolean(),
		default: true,
		env: "NIGHTSHIFT_CLEAN_UP_RUNS",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	cleanUpAfterDays: {
		schema: z.number().int().min(1).max(365),
		default: 90,
	} satisfies Def<number>,
	energyFigures: {
		schema: z.object({
			large: z.number().positive().max(100),
			mid: z.number().positive().max(100),
			small: z.number().positive().max(100),
			input: z.number().min(0).max(1),
			cached: z.number().min(0).max(1),
		}),
		default: { large: 1.5, mid: 0.5, small: 0.15, input: 0.05, cached: 0.01 },
	} satisfies Def<{
		large: number;
		mid: number;
		small: number;
		input: number;
		cached: number;
	}>,
	cleanerWaitNewSchedules: {
		schema: z.boolean(),
		default: false,
	} satisfies Def<boolean>,
	cpuWatts: {
		schema: z.number().positive().max(500),
		default: 8,
	} satisfies Def<number>,
	modelSizes: {
		schema: z
			.record(
				z.string().trim().min(1).max(200),
				z.union([
					z.enum(["large", "mid", "small"]),
					z.number().positive().max(100),
				]),
			)
			.refine((sizes) => Object.keys(sizes).length <= 200, {
				message: "Set at most 200 model sizes.",
			}),
		default: {},
	} satisfies Def<Record<string, "large" | "mid" | "small" | number>>,
	gridCountry: {
		schema: z
			.string()
			.regex(
				/^[a-z]{2}$/,
				"Use the two-letter code of a country, for example nl.",
			)
			.nullable(),
		default: null,
		env: "NIGHTSHIFT_GRID_COUNTRY",
		fromEnv: (raw: string) => raw.trim().toLowerCase() || undefined,
	} satisfies Def<string | null>,
	runsToKeepPerFlow: {
		schema: z.number().int().min(1).max(1000),
		default: 20,
	} satisfies Def<number>,
	claudeBin: {
		schema: z.string().trim().min(1),
		default: "claude",
		env: "NIGHTSHIFT_CLAUDE_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	opencodeBin: {
		schema: z.string().trim().min(1),
		default: "opencode",
		env: "NIGHTSHIFT_OPENCODE_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	codexBin: {
		schema: z.string().trim().min(1),
		default: "codex",
		env: "NIGHTSHIFT_CODEX_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	grokBin: {
		schema: z.string().trim().min(1),
		default: "grok",
		env: "NIGHTSHIFT_GROK_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	copilotBin: {
		schema: z.string().trim().min(1),
		default: "copilot",
		env: "NIGHTSHIFT_COPILOT_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	geminiBin: {
		schema: z.string().trim().min(1),
		default: "gemini",
		env: "NIGHTSHIFT_GEMINI_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	cursorBin: {
		schema: z.string().trim().min(1),
		default: "agent",
		env: "NIGHTSHIFT_CURSOR_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	piBin: {
		schema: z.string().trim().min(1),
		default: "pi",
		env: "NIGHTSHIFT_PI_BIN",
		fromEnv: text,
	} satisfies Def<string>,
	harnesses: {
		schema: z.array(harnessNameSchema).max(harnessNameSchema.options.length),
		default: ["claude-code", "opencode", "codex"],
	} satisfies Def<HarnessName[]>,
	customAgents: {
		schema: z
			.array(customAgentSchema)
			.max(32)
			.refine(
				(agents) => new Set(agents.map((a) => a.slug)).size === agents.length,
				{ message: "Each custom agent needs its own name in flows." },
			),
		default: [],
	} satisfies Def<CustomAgent[]>,
	agentHarness: {
		schema: harnessNameSchema,
		default: "claude-code",
	} satisfies Def<HarnessName>,
	agentModel: {
		schema: z.string().trim().min(1),
		default: "sonnet",
	} satisfies Def<string>,
	agentPermissionMode: {
		schema: permissionModeSchema,
		default: "acceptEdits",
	} satisfies Def<z.infer<typeof permissionModeSchema>>,
	assistantProfile: {
		schema: z.string().trim().max(100),
		default: "",
	} satisfies Def<string>,
	builtinAgents: {
		schema: builtinAnswersSchema,
		default: {},
	} satisfies Def<BuiltinAnswers>,
	decisionDecider: {
		schema: deciderNameSchema,
		default: "typesafe",
	} satisfies Def<DeciderName>,
	keepAwake: {
		schema: z.boolean(),
		default: false,
		env: "NIGHTSHIFT_KEEP_AWAKE",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	host: {
		schema: z.boolean(),
		default: false,
		env: "NIGHTSHIFT_HOST",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	webRequestsPrivateNetwork: {
		schema: z.boolean(),
		default: false,
		env: "NIGHTSHIFT_WEB_REQUESTS_PRIVATE_NETWORK",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	copyProjects: {
		schema: z.boolean(),
		default: true,
		env: "NIGHTSHIFT_COPY_PROJECTS",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	hostAddresses: {
		schema: z.array(hostAddressSchema).max(8),
		default: [],
		env: "NIGHTSHIFT_HOST_ADDRESSES",
		fromEnv: list,
	} satisfies Def<string[]>,
	offlineWorkMinutes: {
		schema: positiveMinutes,
		default: 10,
	} satisfies Def<number>,
	deviceKeyIdleDays: {
		schema: z.number().int().min(1).max(365),
		default: 30,
	} satisfies Def<number>,
	telemetry: {
		schema: z.boolean(),
		default: false,
		env: "NIGHTSHIFT_TELEMETRY",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	usage: {
		schema: z.boolean(),
		default: true,
		env: "NIGHTSHIFT_USAGE",
		fromEnv: onOff,
	} satisfies Def<boolean>,
	usageSeen: {
		schema: z.boolean(),
		default: false,
	} satisfies Def<boolean>,
	telemetryEndpoint: {
		schema: z
			.string()
			.trim()
			.max(2000)
			.refine((value) => value === "" || isHttpAddress(value), {
				message:
					"Use an http:// or https:// address, for example http://localhost:4318.",
			}),
		default: "",
		env: "NIGHTSHIFT_OTLP_ENDPOINT",
		fromEnv: text,
	} satisfies Def<string>,
	telemetryProtocol: {
		schema: telemetryProtocolSchema,
		default: "http/protobuf",
	} satisfies Def<TelemetryProtocol>,
	telemetryHeaders: {
		schema: telemetryHeadersSchema,
		default: {},
	} satisfies Def<Record<string, string>>,
	ollama: {
		schema: ollamaModeSchema,
		default: "auto",
		env: "NIGHTSHIFT_OLLAMA",
		fromEnv: (raw: string) => {
			const value = raw.trim().toLowerCase();
			if (value === "auto") return "auto";
			const on = onOff(value);
			return on === undefined ? undefined : on ? "on" : "off";
		},
	} satisfies Def<OllamaMode>,
	embeddingModel: {
		schema: z
			.string()
			.trim()
			.min(1, "Name a model, for example qwen3-embedding:0.6b.")
			.max(200)
			.regex(/^[\w.:/-]+$/, "Use a model name such as qwen3-embedding:0.6b."),
		fromGround: (ground) => ground.embeddingModel,
		env: "NIGHTSHIFT_EMBEDDING_MODEL",
		fromEnv: text,
	} satisfies Def<string>,
	ollamaAddress: {
		schema: z
			.string()
			.trim()
			.max(2000)
			.refine((value) => value === "" || isHttpAddress(value), {
				message:
					"Use an http:// or https:// address, for example http://studio.local:11434.",
			}),
		default: "",
		env: "OLLAMA_HOST",
		fromEnv: ollamaHostAddress,
	} satisfies Def<string>,
	ollamaHeaders: {
		schema: telemetryHeadersSchema,
		default: {},
	} satisfies Def<Record<string, string>>,
};

export type Defs = typeof DEFS;
export type SettingKey = keyof Defs;
export type Settings = { [K in SettingKey]: z.output<Defs[K]["schema"]> };

export const SETTING_KEYS = Object.keys(DEFS) as SettingKey[];

export const settingsSchema = z.object(
	Object.fromEntries(SETTING_KEYS.map((key) => [key, DEFS[key].schema])) as {
		[K in SettingKey]: Defs[K]["schema"];
	},
);

export const HARNESS_BIN = Object.fromEntries(
	harnessNameSchema.options.map((name) => [
		name,
		HARNESS_CATALOG[name].binSetting,
	]),
) as {
	[K in HarnessName]: (typeof HARNESS_CATALOG)[K]["binSetting"];
} satisfies Record<HarnessName, SettingKey>;

export const settingsPatchSchema = z
	.object(
		Object.fromEntries(
			SETTING_KEYS.map((key) => [key, DEFS[key].schema.nullable().optional()]),
		) as { [K in SettingKey]: z.ZodOptional<z.ZodNullable<Defs[K]["schema"]>> },
	)
	.strict();
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

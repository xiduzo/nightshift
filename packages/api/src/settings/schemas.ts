import type {
	CliCheck,
	CliToolCheck,
	DeciderModels,
	DeciderView,
	HarnessModels,
	HarnessView,
	InstalledSkill,
	McpTestResult,
	McpToolInfo,
} from "@nightshift/agents";
import type {
	DeviceProfile,
	FlowRef,
	OllamaModel,
	OllamaStatus,
	SecretScope,
	SecretSource,
	SecretView,
	SignInResult,
} from "@nightshift/engine";
import type {
	AgentSetupJob,
	AgentSetupStatus,
	AgentSetupView,
	DeciderSetupJob,
	DeciderSetupStatus,
} from "@nightshift/engine/agents";
import {
	type CliTool,
	type Connection,
	cliToolGitSchema,
	type ProfileView,
	type SettingField,
	type SettingKey,
	settingsSchema,
} from "@nightshift/engine/settings";
import {
	agentHarnessSchema,
	agentProfileSchema,
	type CustomAgent,
	customAgentSchema,
	deciderNameSchema,
	harnessNameSchema,
	loginSchema,
	mcpServerSchema,
	modelProfileSchema,
	permissionModeSchema,
} from "@nightshift/flows";
import { z } from "zod";

import type { Context } from "../context";
import { exact } from "../output";

const settingFieldSchema = exact<SettingField>()(
	z.object({
		source: z.enum(["saved", "env", "default"]),
		default: z.unknown(),
		env: z.string().optional(),
		envValue: z.unknown().optional(),
		locked: z.string().optional(),
	}),
);

const daemonSchema = exact<Context["daemon"]>()(
	z.object({
		dataDir: z.string(),
		device: z.object({ id: z.string(), name: z.string(), ownerId: z.string() }),
		lease: z.object({
			host: z.string(),
			pid: z.number(),
			epoch: z.number(),
			since: z.number(),
		}),
	}),
);

export const settingsViewSchema = z.object({
	values: settingsSchema,
	fields: z.record(settingsSchema.keyof(), settingFieldSchema),
	daemon: daemonSchema,
	grid: z.object({
		timeZone: z.string(),
		guess: z.string().nullable(),
		countries: z.array(z.string()),
	}),
});

const flowRefSchema = exact<FlowRef>()(
	z.object({
		projectId: z.string(),
		projectName: z.string(),
		flowName: z.string(),
	}),
);

const secretSourceSchema = exact<SecretSource>()(
	z.enum(["personal", "keychain", "env", "missing"]),
);

export const secretScopeSchema = exact<SecretScope>()(
	z.enum(["computer", "personal"]),
);

const secretViewSchema = exact<SecretView>()(
	z.object({
		name: z.string(),
		scope: secretScopeSchema,
		saved: z.boolean(),
		inEnv: z.boolean(),
		usedBy: z.array(z.string()),
		setAt: z.number().nullable(),
		usedAt: z.number().nullable(),
	}),
);

export const connectionSchema = exact<Connection>()(
	z.object({
		name: z.string(),
		description: z.string().nullable(),
		server: mcpServerSchema,
		variables: z.array(
			z.object({ name: z.string(), source: secretSourceSchema }),
		),
		updatedAt: z.number(),
	}),
);

export const connectionListSchema = z.object({
	connections: z.array(
		connectionSchema.extend({
			usedBy: z.array(flowRefSchema),
			profiles: z.array(z.string()),
		}),
	),
	secrets: z.array(
		secretViewSchema.extend({
			flows: z.array(flowRefSchema),
			tools: z.array(z.string()),
			webhooks: z.array(flowRefSchema),
		}),
	),
	personal: z.enum(["available", "unavailable"]),
});

export const cliCheckSchema = exact<CliCheck>()(
	z.object({
		bin: z.string(),
		path: z.string().nullable(),
		version: z.string().nullable(),
		account: z.string().nullable(),
		signIn: z.enum(["signed_in", "signed_out", "unknown"]),
		facts: z.array(z.object({ label: z.string(), value: z.string() })),
		problem: z.string().nullable(),
		checkedAt: z.number(),
	}),
);

export const cliToolCheckSchema = exact<CliToolCheck>()(
	cliCheckSchema.extend({
		help: z.string().nullable(),
	}),
);

const mcpToolInfoSchema = exact<McpToolInfo>()(
	z.object({
		name: z.string(),
		description: z.string().nullable(),
		inputSchema: z.record(z.string(), z.unknown()),
		outputSchema: z.record(z.string(), z.unknown()).optional(),
	}),
);

export const mcpTestResultSchema = exact<McpTestResult>()(
	z.object({
		ok: z.boolean(),
		server: z.object({ name: z.string(), version: z.string() }).nullable(),
		tools: z.array(mcpToolInfoSchema),
		error: z.string().nullable(),
		ms: z.number(),
	}),
);

export const mcpToolsSchema = z.object({
	ok: z.boolean(),
	tools: z.array(mcpToolInfoSchema),
	error: z.string().nullable(),
});

export const cliToolSchema = exact<CliTool>()(
	z.object({
		name: z.string(),
		program: z.string().nullable(),
		description: z.string().nullable(),
		login: loginSchema.nullable(),
		git: cliToolGitSchema.nullable(),
		updatedAt: z.number(),
	}),
);

export const cliToolListSchema = z.array(
	cliToolSchema.extend({
		usedBy: z.array(flowRefSchema),
		profiles: z.array(z.string()),
		signedInAt: z.number().nullable(),
		loginState: z
			.object({
				signsInHere: z.boolean(),
				projects: z.array(
					z.object({
						projectId: z.string(),
						projectName: z.string(),
						signedInAt: z.number().nullable(),
					}),
				),
				missing: z.array(z.string()),
			})
			.nullable(),
	}),
);

export const signInResultSchema = exact<SignInResult>()(
	z.object({
		ok: z.boolean(),
		output: z.string(),
		signedInAt: z.number().nullable(),
	}),
);

export const customAgentViewSchema = exact<CustomAgent>()(customAgentSchema);

export const harnessViewSchema = exact<HarnessView<SettingKey, SettingField>>()(
	z.object({
		name: agentHarnessSchema,
		label: z.string(),
		initials: z.string(),
		pkg: z.string(),
		note: z.string(),
		offMachine: z.string(),
		defaultModel: z.string(),
		models: z.array(z.string()),
		listing: z.string().nullable(),
		added: z.boolean(),
		bin: z.string(),
		binSetting: settingsSchema.keyof().nullable(),
		binSource: settingFieldSchema.nullable(),
		profiles: z.array(z.string()),
		custom: customAgentSchema.nullable(),
	}),
);

export const harnessModelsSchema = exact<HarnessModels>()(
	z.object({
		models: z.array(z.string()),
		listed: z.number(),
		problem: z.string().nullable(),
		checkedAt: z.number(),
	}),
);

export const installedSkillSchema = exact<InstalledSkill>()(
	z.object({
		name: z.string(),
		description: z.string().nullable(),
		source: z.enum(["project", "computer"]),
	}),
);

export const deciderModelsSchema = exact<DeciderModels>()(
	z.object({
		models: z.array(z.string()),
		valueModels: z.array(z.string()),
		listed: z.number(),
		problem: z.string().nullable(),
	}),
);

export const deciderViewSchema = exact<DeciderView<SecretSource>>()(
	z.object({
		name: deciderNameSchema,
		label: z.string(),
		pkg: z.string(),
		models: z.array(z.string()),
		listed: z.number(),
		listProblem: z.string().nullable(),
		defaultModel: z.string(),
		apiKey: z.string().nullable(),
		apiKeySource: secretSourceSchema.nullable(),
		value: z
			.object({ defaultModel: z.string(), models: z.array(z.string()) })
			.nullable(),
		address: z.enum(["required", "optional"]).nullable(),
		probability: z.boolean(),
	}),
);

export const profileViewSchema = exact<ProfileView>()(
	z.union([
		agentProfileSchema.extend({ id: z.string(), updatedAt: z.number() }),
		modelProfileSchema.extend({ id: z.string(), updatedAt: z.number() }),
	]),
);

export const deviceProfileSchema = exact<DeviceProfile>()(
	z.object({
		id: z.string(),
		name: z.string(),
		kind: z.enum(["agent", "model"]),
		permissionMode: permissionModeSchema.optional(),
	}),
);

const profileUse = {
	id: z.string(),
	updatedAt: z.number(),
	usedBy: z.array(flowRefSchema.extend({ nodeIds: z.array(z.string()) })),
};

export const profileListSchema = z.array(
	z.union([
		agentProfileSchema.extend(profileUse),
		modelProfileSchema.extend(profileUse),
	]),
);

export const ollamaStatusSchema = exact<OllamaStatus>()(
	z.object({
		where: z.string().nullable(),
		from: z.enum(["setting", "env", "local"]),
		started: z.boolean(),
		installed: z.boolean(),
		answers: z.boolean(),
		model: z.string(),
		hasModel: z.boolean(),
		download: z
			.object({
				percent: z.number(),
				running: z.boolean(),
				error: z.string().nullable(),
			})
			.nullable(),
		missingSecrets: z.array(z.string()),
	}),
);

export const ollamaModelSchema = exact<OllamaModel>()(
	z.object({
		name: z.string(),
		size: z.number(),
		embedding: z.boolean().nullable(),
	}),
);

const agentSetupJobSchema = exact<AgentSetupJob>()(
	z.discriminatedUnion("state", [
		z.object({ state: z.literal("idle") }),
		z.object({ state: z.literal("installing"), since: z.number() }),
		z.object({
			state: z.literal("installed"),
			path: z.string(),
			at: z.number(),
		}),
		z.object({
			state: z.literal("install-failed"),
			problem: z.string(),
			output: z.string(),
			at: z.number(),
		}),
		z.object({ state: z.literal("checking"), since: z.number() }),
		z.object({
			state: z.literal("signing-in"),
			url: z.string().nullable(),
			since: z.number(),
		}),
		z.object({
			state: z.literal("code-needed"),
			url: z.string().nullable(),
			since: z.number(),
		}),
		z.object({
			state: z.literal("sign-in-failed"),
			problem: z.string(),
			at: z.number(),
		}),
		z.object({
			state: z.literal("ready"),
			profileId: z.string(),
			profileName: z.string(),
			account: z.string().nullable(),
			at: z.number(),
		}),
		z.object({ state: z.literal("cancelled"), at: z.number() }),
	]),
);

export const agentSetupViewSchema = exact<AgentSetupView>()(
	z.object({
		harness: harnessNameSchema,
		label: z.string(),
		vendor: z.string(),
		path: z.string().nullable(),
		install: z.object({ command: z.string(), source: z.string() }),
		signIn: z.object({ command: z.string() }),
		job: agentSetupJobSchema,
	}),
);

export const agentSetupStatusSchema = exact<AgentSetupStatus>()(
	z.object({
		available: z.boolean(),
		reason: z.enum(["elsewhere", "container", "platform"]).nullable(),
		message: z.string().nullable(),
		agents: z.array(agentSetupViewSchema),
	}),
);

const deciderSetupJobSchema = exact<DeciderSetupJob>()(
	z.discriminatedUnion("state", [
		z.object({ state: z.literal("idle") }),
		z.object({ state: z.literal("installing"), since: z.number() }),
		z.object({
			state: z.literal("install-failed"),
			problem: z.string(),
			output: z.string(),
			at: z.number(),
		}),
		z.object({ state: z.literal("starting"), since: z.number() }),
		z.object({
			state: z.literal("downloading"),
			percent: z.number(),
			since: z.number(),
		}),
		z.object({
			state: z.literal("failed"),
			problem: z.string(),
			at: z.number(),
		}),
		z.object({
			state: z.literal("ready"),
			decider: deciderNameSchema,
			profileId: z.string(),
			profileName: z.string(),
			at: z.number(),
		}),
		z.object({ state: z.literal("cancelled"), at: z.number() }),
	]),
);

export const deciderSetupStatusSchema = exact<DeciderSetupStatus>()(
	z.object({
		available: z.boolean(),
		reason: z.enum(["elsewhere", "container", "platform"]).nullable(),
		message: z.string().nullable(),
		current: z.object({ decider: deciderNameSchema, chosen: z.boolean() }),
		local: z.object({
			model: z.string(),
			bytes: z.number(),
			where: z.string().nullable(),
			installed: z.boolean(),
			answers: z.boolean(),
			hasModel: z.boolean(),
			install: z
				.discriminatedUnion("kind", [
					z.object({
						kind: z.literal("brew"),
						command: z.string(),
					}),
					z.object({
						kind: z.literal("download"),
						url: z.string(),
					}),
				])
				.nullable(),
		}),
		typesafe: z.object({
			keySaved: z.boolean(),
			keyPage: z.string(),
		}),
		job: deciderSetupJobSchema,
	}),
);

import {
	ACP_DEFAULT_MODEL,
	deciderModelsAt,
	deciderViews,
	harnessViews,
	installedSkills,
} from "@nightshift/agents";
import {
	HARNESS_BIN,
	type SettingField,
	type SettingKey,
} from "@nightshift/engine/settings";
import {
	agentHarnessSchema,
	customAgentSchema,
	deciderNameSchema,
	harnessNameSchema,
	isAgentProfile,
	isCustomHarness,
	modelAddressSchema,
} from "@nightshift/flows";
import { now } from "@nightshift/time";
import { z } from "zod";
import { output } from "../output";
import { ownerProcedure } from "../procedures";
import {
	customAgentViewSchema,
	deciderModelsSchema,
	deciderViewSchema,
	harnessModelsSchema,
	harnessViewSchema,
	installedSkillSchema,
} from "./schemas";

export const harnesses = {
	list: ownerProcedure
		.route({
			summary:
				"Lists the harnesses Agent nodes can run on: the built-in ones, then the custom agents.",
		})
		.output(output(z.array(harnessViewSchema)))
		.handler(({ context }) => {
			const values = context.settings.current();
			const view = context.settings.view();
			return harnessViews({
				added: values.harnesses,
				customAgents: values.customAgents,
				bin: (
					name,
				): { bin: string; setting: SettingKey; source: SettingField } => ({
					bin: values[HARNESS_BIN[name]],
					setting: HARNESS_BIN[name],
					source: view.fields[HARNESS_BIN[name]],
				}),
				profilesOn: (name) =>
					context.profiles
						.list()
						.filter((p) => isAgentProfile(p) && p.harness === name)
						.map((p) => p.name),
			});
		}),
	saveCustom: ownerProcedure
		.route({
			summary:
				"Adds a custom agent, or changes one. Its name in flows stays the same.",
		})
		.output(output(customAgentViewSchema))
		.input(
			customAgentSchema.extend({
				previousSlug: customAgentSchema.shape.slug.optional(),
			}),
		)
		.handler(({ context, input }) => {
			const { previousSlug, ...agent } = input;
			return context.deviceConfig.saveCustomAgent(context.actor, {
				agent,
				previousSlug,
			});
		}),
	add: ownerProcedure
		.route({ summary: "Adds a built-in harness on this computer." })
		.output(output(z.void()))
		.input(z.object({ harness: harnessNameSchema }))
		.handler(({ context, input }) =>
			context.deviceConfig.addHarness(context.actor, {
				harness: input.harness,
			}),
		),
	remove: ownerProcedure
		.route({
			summary:
				"Removes a harness from this computer, unless a profile runs on it.",
		})
		.output(output(z.void()))
		.input(z.object({ harness: agentHarnessSchema }))
		.handler(({ context, input }) =>
			context.deviceConfig.removeHarness(context.actor, {
				harness: input.harness,
			}),
		),
	models: ownerProcedure
		.route({
			summary:
				"Lists the models a harness offers: its known models, then what its CLI lists.",
		})
		.output(output(harnessModelsSchema))
		.input(z.object({ harness: agentHarnessSchema }))
		.handler(({ context, input }) =>
			isCustomHarness(input.harness)
				? {
						models: [ACP_DEFAULT_MODEL],
						listed: 0,
						problem: null,
						checkedAt: now(),
					}
				: context.checks.models(
						input.harness,
						context.settings.current()[HARNESS_BIN[input.harness]],
					),
		),
	skills: ownerProcedure
		.route({
			summary:
				"Lists the skills a harness can run, for a project or for this computer.",
		})
		.output(output(z.array(installedSkillSchema)))
		.input(
			z.object({
				harness: agentHarnessSchema,
				projectId: z.string().optional(),
			}),
		)
		.handler(async ({ context, input }) => {
			const projects = input.projectId
				? await context.space.listProjects().catch(() => [])
				: [];
			const project = projects.find((p) => p.id === input.projectId);
			return installedSkills(input.harness, {
				projectPath: project?.repoPath ?? null,
			});
		}),
};

export const deciders = {
	list: ownerProcedure
		.route({
			summary:
				"Lists the deciders Decision and Value nodes can use, with their models and API keys.",
		})
		.output(output(z.array(deciderViewSchema)))
		.handler(({ context }) =>
			deciderViews((name) => context.connections.secretSource(name), {
				ollama: () => {
					const at = context.ollama.endpoint();
					return { host: at.address, headers: at.headers };
				},
			}),
		),
	modelsAt: ownerProcedure
		.route({
			summary:
				"Lists the models of the server at a Model Profile's address, and says why it does not answer.",
		})
		.output(output(deciderModelsSchema))
		.input(
			z.object({ decider: deciderNameSchema, address: modelAddressSchema }),
		)
		.handler(({ context, input }) =>
			deciderModelsAt(input.decider, input.address, {
				secret: (name) => context.connections.secret(name),
			}),
		),
};

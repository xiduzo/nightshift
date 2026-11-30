import {
	type AgentNode,
	type HarnessName as BuiltInHarnessName,
	type CustomAgent,
	customAgentSlug,
	HARNESS_CATALOG,
	harnessNameSchema,
	isCustomHarness,
} from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";

import { harnessQueries } from "../queries";

export type HarnessName = NonNullable<AgentNode["harness"]>;
export type { BuiltInHarnessName };

export type HarnessInfo = {
	value: BuiltInHarnessName;
	label: string;
	initials: string;
	note: string;
	defaultModel: string;
	models: readonly string[];
	setting: `${string}Bin`;
	offMachine: string;
};

export const HARNESSES: readonly HarnessInfo[] = harnessNameSchema.options.map(
	(name): HarnessInfo => {
		const facts = HARNESS_CATALOG[name];
		return {
			value: name,
			label: facts.label,
			initials: facts.initials,
			note: facts.note,
			defaultModel: facts.defaultModel,
			models: facts.suggestedModels,
			setting: facts.binSetting,
			offMachine: facts.offMachine,
		};
	},
);

export type HarnessView = Omit<HarnessInfo, "value" | "setting"> & {
	value: HarnessName;
	setting: HarnessInfo["setting"] | null;
};

export function customAgentInfo(
	name: `acp:${string}`,
	agent: Pick<CustomAgent, "label"> | undefined,
): HarnessView {
	const label = agent?.label ?? customAgentSlug(name);
	return {
		value: name,
		label: agent ? label : `${label} (not added)`,
		initials: label.slice(0, 2).toUpperCase(),
		note: agent
			? `Model default: the model set in ${label}. You can type another model it offers.`
			: "This computer does not have this custom agent. Add it under Your harnesses in Settings, or pick another harness.",
		defaultModel: "default",
		models: ["default"],
		setting: null,
		offMachine: `Prompts and project files go wherever ${label} sends them.`,
	};
}

export function harnessInfo(
	name: HarnessName,
	customAgents: readonly CustomAgent[] = [],
): HarnessView {
	if (isCustomHarness(name)) {
		const slug = customAgentSlug(name);
		return customAgentInfo(
			name,
			customAgents.find((a) => a.slug === slug),
		);
	}
	return (
		HARNESSES.find((h) => h.value === name) ?? (HARNESSES[0] as HarnessInfo)
	);
}

export const isHarnessName = (name: string): name is HarnessName =>
	HARNESSES.some((h) => h.value === name) ||
	/^acp:[a-z0-9][a-z0-9-]{0,39}$/.test(name);

export function useCustomAgents(): CustomAgent[] {
	const query = useQuery({
		...harnessQueries.list(),
		staleTime: 60_000,
		meta: { quietErrors: true },
	});
	return (query.data ?? []).flatMap((h) => (h.custom ? [h.custom] : []));
}

export function switchHarness(
	node: AgentNode,
	harness: HarnessName,
	customAgents: readonly CustomAgent[] = [],
): AgentNode {
	if (node.harness === harness) return node;
	const before = node.harness ? harnessInfo(node.harness, customAgents) : null;
	const model = node.model ?? "";
	const keepModel =
		model.trim() !== "" && before !== null && !before.models.includes(model);
	return {
		...node,
		harness,
		model: keepModel ? model : harnessInfo(harness, customAgents).defaultModel,
	};
}

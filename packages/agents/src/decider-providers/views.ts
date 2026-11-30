import { deciderAddress, deciderNameSchema } from "@nightshift/flows";

import type { DeciderName } from "../port";
import type { DeciderContext } from "./decider-record";
import { deciderModels } from "./models";
import { DECIDER_ADAPTERS } from "./registry";

export type DeciderView<Source> = {
	name: DeciderName;
	label: string;
	pkg: string;
	models: string[];
	listed: number;
	listProblem: string | null;
	defaultModel: string;
	apiKey: string | null;
	apiKeySource: Source | null;
	value: { defaultModel: string; models: string[] } | null;
	address: "required" | "optional" | null;
	probability: boolean;
};

export function deciderViews<Source>(
	secretSource: (name: string) => Source,
	context: DeciderContext = {},
): Promise<DeciderView<Source>[]> {
	return Promise.all(
		deciderNameSchema.options.map(async (name) => {
			const adapter = DECIDER_ADAPTERS[name];
			const offered = await deciderModels(name, context);
			return {
				name,
				label: adapter.label,
				pkg: adapter.pkg,
				models: offered.models,
				listed: offered.listed,
				listProblem: offered.problem,
				defaultModel: adapter.defaultModel,
				apiKey: adapter.apiKey,
				apiKeySource: adapter.apiKey ? secretSource(adapter.apiKey) : null,
				value: adapter.value
					? {
							defaultModel: adapter.value.defaultModel,
							models: offered.valueModels,
						}
					: null,
				address: deciderAddress(name),
				probability: adapter.probability !== false,
			};
		}),
	);
}

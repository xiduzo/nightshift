import {
	createOllamaQueries,
	createSettingsQueries,
	createUsageQueries,
} from "@nightshift/client";
import { orpc } from "@/shared/api";

export const settingsQueries = createSettingsQueries(orpc);

export const settingsMutations = {
	save: settingsQueries.save,
};

export const builtinQueries = {
	status: () => orpc.assistant.agents.queryOptions(),
};

export const ollamaQueries = createOllamaQueries(orpc);

export const ollamaMutations = {
	pull: ollamaQueries.pull,
};

export const usageQueries = createUsageQueries(orpc);

export const usageMutations = {
	resetId: usageQueries.resetId,
};

import type { ApiQueryUtils } from "../api";

export function createSettingsQueries(orpc: ApiQueryUtils) {
	return {
		get: () => orpc.settings.get.queryOptions(),
		save: orpc.settings.save.mutationOptions,
	};
}

export function createOllamaQueries(orpc: ApiQueryUtils) {
	return {
		status: (model?: string) =>
			model
				? orpc.ollama.status.queryOptions({ input: { model } })
				: orpc.ollama.status.queryOptions(),
		models: () => orpc.ollama.models.queryOptions(),
		pull: orpc.ollama.pull.mutationOptions,
	};
}

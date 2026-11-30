import { isLoopbackHost } from "../contract";
import type { OllamaSecretsPort, OllamaSettingsPort } from "./ports";

export const OLLAMA_LOCAL = "http://127.0.0.1:11434";

export type OllamaEndpoint = {
	address: string;
	headers: Record<string, string>;
	secretValues: string[];
	missing: string[];
	where: string | null;
	from: "setting" | "env" | "local";
};

export function whereOf(address: string): string | null {
	try {
		const { hostname } = new URL(address);
		return isLoopbackHost(hostname) ? null : hostname;
	} catch {
		return address;
	}
}

export async function resolveOllamaEndpoint(deps: {
	settings: Pick<OllamaSettingsPort, "current" | "view">;
	secrets: Pick<OllamaSecretsPort, "expandEnv">;
}): Promise<OllamaEndpoint> {
	const { values, fields } = deps.settings.view();
	const set = values.ollamaAddress.trim();
	const address = (set || OLLAMA_LOCAL).replace(/\/+$/, "");
	const source = fields.ollamaAddress.source;
	const from = set === "" ? "local" : source === "saved" ? "setting" : "env";
	const where = whereOf(address);
	const wanted = from === "local" ? {} : values.ollamaHeaders;
	if (Object.keys(wanted).length === 0) {
		return { address, headers: {}, secretValues: [], missing: [], where, from };
	}
	const expanded = await deps.secrets.expandEnv(wanted);
	return expanded.ok
		? {
				address,
				headers: expanded.env,
				secretValues: expanded.values,
				missing: [],
				where,
				from,
			}
		: {
				address,
				headers: {},
				secretValues: [],
				missing: expanded.missing,
				where,
				from,
			};
}

export function knowledgeModel(
	settings: Pick<OllamaSettingsPort, "current">,
): string {
	return settings.current().embeddingModel;
}

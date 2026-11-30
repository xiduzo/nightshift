import { messageOf } from "@nightshift/refusal";
import type { AnyTextAdapter } from "@tanstack/ai";
import { createOllamaChat, OllamaTextModels } from "@tanstack/ai-ollama";
import { Ollama } from "ollama";
import { AddressError } from "./address";
import { ChatEvaluateAdapter } from "./chat-evaluate";

export type OllamaAddress = {
	host: string;
	headers?: Record<string, string>;
};

const OLLAMA_DEFAULT: OllamaAddress = { host: "http://127.0.0.1:11434" };

export function ollamaChat(
	model: string,
	at: OllamaAddress = OLLAMA_DEFAULT,
): AnyTextAdapter {
	return createOllamaChat(model, {
		host: at.host,
		...(at.headers && Object.keys(at.headers).length > 0
			? { headers: at.headers }
			: {}),
	});
}

export const OLLAMA_MODELS: readonly string[] = [...new Set(OllamaTextModels)];

export const OLLAMA_DEFAULT_MODEL = "llama3.2:latest";

export const LOCAL_DECIDER_MODEL = {
	name: OLLAMA_DEFAULT_MODEL,
	bytes: 2_000_000_000,
} as const;

export function ollamaDecider(
	model: string,
	at: OllamaAddress = OLLAMA_DEFAULT,
): ChatEvaluateAdapter {
	return new ChatEvaluateAdapter(model, "ollama", "Ollama", (m) =>
		ollamaChat(m, at),
	);
}

const LISTING_TIMEOUT_MS = 2_000;

export async function ollamaModels(
	at: OllamaAddress = OLLAMA_DEFAULT,
): Promise<string[]> {
	const client = new Ollama({
		host: at.host,
		...(at.headers ? { headers: at.headers } : {}),
		fetch: ((input: string | URL | Request, init?: RequestInit) =>
			fetch(input, {
				...init,
				signal: AbortSignal.timeout(LISTING_TIMEOUT_MS),
			})) as typeof fetch,
	});
	try {
		const { models } = await client.list();
		return models.map((m) => m.name);
	} catch (error) {
		const message = messageOf(error);
		if (NOT_RUNNING.test(message) || /timed? ?out|abort/i.test(message)) {
			throw new AddressError(
				"silent",
				`Ollama does not answer ${placeOf(at)}. Start Ollama to see the models you pulled.`,
			);
		}
		throw new Error(`Ollama did not list its models: ${message}`);
	}
}

function placeOf(at: OllamaAddress): string {
	try {
		const { hostname } = new URL(at.host);
		return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(hostname)
			? "on this computer"
			: `at ${hostname}`;
	} catch {
		return "on this computer";
	}
}

const MODEL_NOT_FOUND = /model ['"]?([^'"\s]+)['"]? not found/i;

const NOT_RUNNING =
	/unable to connect|fetch failed|ECONNREFUSED|ConnectionRefused|connection refused/i;

export function ollamaProblem(
	message: string,
	model: string,
): string | undefined {
	const missing = MODEL_NOT_FOUND.exec(message);
	if (missing) {
		const name = missing[1] ?? model;
		return `The model ${name} is not on this computer. Download it from its model profile in Settings. Then run the step again.`;
	}
	if (NOT_RUNNING.test(message)) {
		return "Ollama is not running on this computer. Start it, or let Night Shift start it in Settings. Then run the step again.";
	}
	return undefined;
}

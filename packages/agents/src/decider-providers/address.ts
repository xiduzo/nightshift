import { messageOf } from "@nightshift/refusal";
import type { AnyTextAdapter } from "@tanstack/ai";

const LISTING_TIMEOUT_MS = 3_000;

const NOT_ANSWERING =
	/unable to connect|fetch failed|ECONNREFUSED|ConnectionRefused|connection refused|ENOTFOUND|getaddrinfo|timed? ?out|abort/i;

export class AddressError extends Error {
	readonly reason: "silent" | "refused" | "other";
	constructor(reason: "silent" | "refused" | "other", message: string) {
		super(message);
		this.name = "AddressError";
		this.reason = reason;
	}
}

export function withBearer(
	headers: Record<string, string>,
	apiKey: string | undefined,
): Record<string, string> {
	const authorized = Object.keys(headers).some(
		(name) => name.toLowerCase() === "authorization",
	);
	return apiKey && !authorized
		? { ...headers, Authorization: `Bearer ${apiKey}` }
		: headers;
}

export type AddressAccess = {
	root: string;
	headers: Record<string, string>;
	apiKey: string | undefined;
};

export async function addressModels(at: AddressAccess): Promise<string[]> {
	let response: Response;
	try {
		response = await fetch(`${at.root}/v1/models`, {
			headers: withBearer(at.headers, at.apiKey),
			signal: AbortSignal.timeout(LISTING_TIMEOUT_MS),
		});
	} catch (error) {
		const message = messageOf(error);
		const silent =
			NOT_ANSWERING.test(message) ||
			(error instanceof Error && error.name === "TimeoutError");
		throw silent
			? new AddressError(
					"silent",
					`Nothing answers at ${at.root}. Start the server, or check the address.`,
				)
			: new AddressError("other", `${at.root} did not answer: ${message}`);
	}
	if (response.status === 401 || response.status === 403) {
		throw new AddressError(
			"refused",
			`${at.root} refuses the API key. Check the secret of the address.`,
		);
	}
	if (!response.ok) {
		throw new AddressError(
			"other",
			`${at.root} did not list its models (HTTP ${response.status}). Check the address.`,
		);
	}
	const body = (await response.json().catch(() => null)) as {
		data?: { id?: unknown }[];
		models?: { name?: unknown }[];
	} | null;
	if (Array.isArray(body?.data)) {
		return body.data.flatMap((model) =>
			typeof model.id === "string" ? [model.id] : [],
		);
	}
	if (Array.isArray(body?.models)) {
		return body.models.flatMap((model) =>
			typeof model.name === "string" ? [model.name] : [],
		);
	}
	throw new Error(
		`${at.root} did not list its models. Check that the address is the server's.`,
	);
}

export async function compatibleChat(
	model: string,
	at: AddressAccess,
): Promise<AnyTextAdapter> {
	const { openaiCompatibleText } = await import(
		"@tanstack/ai-openai/compatible"
	);
	return openaiCompatibleText(model, {
		name: "compatible",
		baseURL: `${at.root}/v1`,
		apiKey: at.apiKey ?? "none",
		defaultHeaders: at.headers,
	});
}

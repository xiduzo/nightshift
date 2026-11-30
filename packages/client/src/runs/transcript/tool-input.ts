import { isRecord } from "@nightshift/flows";

export type AgentToolCall = {
	name: string;
	input?: unknown;
	result?: string;
	failed?: boolean;
};

export function toolName(name: string): string {
	const mcp = /^mcp__.+?__(.+)$/.exec(name);
	return (mcp?.[1] ?? name).toLowerCase();
}

export function stringField(
	input: unknown,
	keys: readonly string[],
): string | undefined {
	if (!isRecord(input)) return undefined;
	for (const key of keys) {
		const value = input[key];
		if (typeof value === "string") return value;
	}
	return undefined;
}

export function jsonResult(result: string | undefined): unknown {
	if (result === undefined) return undefined;
	try {
		return JSON.parse(result);
	} catch {
		return undefined;
	}
}

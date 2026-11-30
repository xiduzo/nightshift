import { createHmac } from "node:crypto";

const MINUTE_MS = 60_000;

export function hashId(key: string, id: string): string {
	return createHmac("sha256", key).update(id).digest("hex").slice(0, 16);
}

export function minuteOf(at: number): number {
	return Math.floor(at / MINUTE_MS) * MINUTE_MS;
}

export function secondsOf(ms: number): number {
	if (!Number.isFinite(ms)) return 0;
	return Math.max(0, Math.round(ms / 1000));
}

export function hoursOf(ms: number): number {
	return secondsOf(ms) / 3600;
}

export function modelFamily(model: string): string {
	const name = model.toLowerCase();
	if (
		name.includes("ollama") ||
		name.includes("local") ||
		name.includes("private") ||
		name.startsWith("http:") ||
		name.startsWith("https:")
	) {
		return "_OTHER";
	}
	if (name.includes("claude")) {
		if (name.includes("opus")) return "claude-opus";
		if (name.includes("haiku")) return "claude-haiku";
		if (name.includes("sonnet")) return "claude-sonnet";
		return "_OTHER";
	}
	if (name.includes("gpt-5") || name.includes("gpt5")) return "gpt-5";
	if (name.includes("gemini")) return "gemini";
	if (name.includes("grok")) return "grok";
	return "_OTHER";
}

export function providerOf(harness: string): string | undefined {
	switch (harness) {
		case "claude-code":
			return "anthropic";
		case "codex":
			return "openai";
		case "grok-build":
			return "x_ai";
		case "gemini":
			return "gcp.gemini";
		default:
			return undefined;
	}
}

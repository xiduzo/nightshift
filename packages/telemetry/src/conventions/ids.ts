import { createHash } from "node:crypto";

function hex(text: string, length: number): string {
	return createHash("sha256").update(text).digest("hex").slice(0, length);
}

export function traceIdOf(runId: string): string {
	return hex(`nightshift:trace:${runId}`, 32);
}

export function runSpanIdOf(runId: string): string {
	return hex(`nightshift:run:${runId}`, 16);
}

export function stepSpanIdOf(stepId: string): string {
	return hex(`nightshift:step:${stepId}`, 16);
}

export function laterSpanIdOf(id: string, seq: number): string {
	return hex(`nightshift:part:${id}:${seq}`, 16);
}

export function innerSpanIdOf(
	stepId: string,
	kind: string,
	from: number,
): string {
	return hex(`nightshift:${kind}:${stepId}:${from}`, 16);
}

export function stepTraceparent(runId: string, stepId: string): string {
	return `00-${traceIdOf(runId)}-${stepSpanIdOf(stepId)}-01`;
}

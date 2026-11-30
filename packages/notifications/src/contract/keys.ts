export function gateKey(gate: { runId: string; stepId: string }): string {
	return `${gate.runId}:${gate.stepId}`;
}

export function runEndKey(runId: string, seq: number): string {
	return `${runId}:end:${seq}`;
}

export function deviceWaitKey(wait: { runId: string; stepId: string }): string {
	return `${wait.runId}:wait:${wait.stepId}`;
}

export function scheduleMissedKey(missed: {
	projectId: string;
	scheduleId: string;
	at: number;
}): string {
	return `${MISSED}:${missed.projectId}:${missed.scheduleId}:${missed.at}`;
}

export function needsALookKey(turn: {
	projectId: string;
	flow: string;
	runId: string;
}): string {
	return `${LOOK}:${turn.projectId}:${turn.flow}:${turn.runId}`;
}

export function waitingKey(at: number): string {
	return `waiting:${at}`;
}

export type NotificationKey =
	| { kind: "gate"; runId: string; stepId: string }
	| { kind: "run-end"; runId: string; seq: number }
	| { kind: "device-wait"; runId: string; stepId: string }
	| { kind: "waiting"; at: number }
	| { kind: "look"; projectId: string; flow: string; runId: string };

const WAITING = "waiting";
const MISSED = "missed";
const LOOK = "look";

function integer(part: string): number | null {
	return /^\d+$/.test(part) ? Number(part) : null;
}

export function parseKey(key: string): NotificationKey | null {
	const parts = key.split(":");
	if (parts.some((part) => part === "")) return null;
	const [first, second, third] = parts;
	if (first === undefined || second === undefined) return null;
	if (first === LOOK) {
		const [, projectId, flow, runId] = parts;
		return parts.length === 4 && projectId && flow && runId
			? { kind: "look", projectId, flow, runId }
			: null;
	}
	if (parts.length === 2) {
		if (first !== WAITING)
			return { kind: "gate", runId: first, stepId: second };
		const at = integer(second);
		return at === null ? null : { kind: "waiting", at };
	}
	if (parts.length === 3 && first !== WAITING && second === "end") {
		const seq = third === undefined ? null : integer(third);
		return seq === null ? null : { kind: "run-end", runId: first, seq };
	}
	if (parts.length === 3 && first !== WAITING && second === "wait" && third) {
		return { kind: "device-wait", runId: first, stepId: third };
	}
	return null;
}

export function parseGateKey(
	key: string,
): { runId: string; stepId: string } | null {
	const parsed = parseKey(key);
	return parsed?.kind === "gate"
		? { runId: parsed.runId, stepId: parsed.stepId }
		: null;
}

export function parseDeviceWaitKey(
	key: string,
): { runId: string; stepId: string } | null {
	const parsed = parseKey(key);
	return parsed?.kind === "device-wait"
		? { runId: parsed.runId, stepId: parsed.stepId }
		: null;
}

export function parseNeedsALookKey(
	key: string,
): { projectId: string; flow: string; runId: string } | null {
	const parsed = parseKey(key);
	return parsed?.kind === "look"
		? { projectId: parsed.projectId, flow: parsed.flow, runId: parsed.runId }
		: null;
}

export function isGateKey(key: string): boolean {
	return parseGateKey(key) !== null;
}

export function isWaitingKey(key: string): boolean {
	return parseKey(key)?.kind === "waiting";
}

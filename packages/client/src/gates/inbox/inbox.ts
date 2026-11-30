import type { OpenGate } from "./types";

export function waitingForYou(
	gates: readonly Pick<OpenGate, "canAnswer">[],
): number {
	return gates.filter((gate) => gate.canAnswer).length;
}

export function waitedText(ms: number): string {
	const minutes = Math.floor(Math.max(0, ms) / 60_000);
	if (minutes < 1) return "under a minute";
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
	}
	const days = Math.floor(hours / 24);
	return days === 1 ? "1 day" : `${days} days`;
}

export function gateRun(gate: Pick<OpenGate, "flowName" | "runTitle">): {
	flow: string;
	detail: string | null;
} {
	const { flowName, runTitle } = gate;
	if (!flowName) return { flow: "Quick run", detail: runTitle || null };
	const prefix = `${flowName} · `;
	const detail =
		runTitle === flowName
			? ""
			: runTitle.startsWith(prefix)
				? runTitle.slice(prefix.length)
				: runTitle;
	return { flow: flowName, detail: detail || null };
}

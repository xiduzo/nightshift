import { firstLine, probe } from "../../doctor";

type Version = readonly [number, number, number];

const THINKING_DISPLAY_SINCE: Version = [2, 1, 94];

const OTEL_KEPT_SINCE: Version = [2, 1, 128];

export function claudeCodeVersion(
	output: string,
): [number, number, number] | null {
	const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(firstLine(output) ?? "");
	if (!match) return null;
	return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function atLeast(version: Version | null, since: Version): boolean {
	if (!version) return false;
	for (let i = 0; i < 3; i++) {
		const have = version[i] ?? 0;
		const need = since[i] ?? 0;
		if (have !== need) return have > need;
	}
	return true;
}

export function knowsThinkingDisplay(version: Version | null): boolean {
	return atLeast(version, THINKING_DISPLAY_SINCE);
}

export function keepsOtelFromCommands(version: Version | null): boolean {
	return atLeast(version, OTEL_KEPT_SINCE);
}

const versions = new Map<string, Promise<Version | null>>();

function claudeVersionOf(
	executable: string,
	run: (argv: string[]) => ReturnType<typeof probe>,
): Promise<Version | null> {
	const known = versions.get(executable);
	if (known) return known;
	const answer = run([...executable.split(" ").filter(Boolean), "--version"])
		.then((out) => (out.code === 0 ? claudeCodeVersion(out.stdout) : null))
		.catch(() => null);
	versions.set(executable, answer);
	return answer;
}

export async function claudeKnowsThinkingDisplay(
	executable: string,
	run: (argv: string[]) => ReturnType<typeof probe> = probe,
): Promise<boolean> {
	return knowsThinkingDisplay(await claudeVersionOf(executable, run));
}

export async function claudeKeepsOtelFromCommands(
	executable: string,
	run: (argv: string[]) => ReturnType<typeof probe> = probe,
): Promise<boolean> {
	return keepsOtelFromCommands(await claudeVersionOf(executable, run));
}

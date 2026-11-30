import {
	HARNESS_CATALOG,
	type HarnessName,
	isAgentProfile,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { ProfileView } from "./profile-edits";

const AGENT_HARNESSES = [
	"claude-code",
	"codex",
	"opencode",
	"pi",
] as const satisfies readonly HarnessName[];

const TOOL_PROGRAMS: Readonly<Record<string, string>> = {
	gh: "GitHub CLI",
	acli: "Atlassian CLI",
};

export type FoundProgram =
	| {
			kind: "agent";
			program: string;
			harness: HarnessName;
			label: string;
	  }
	| { kind: "tool"; program: string; label: string };

export type SetUpProgram =
	| { kind: "agent"; profileId: string; name: string }
	| { kind: "tool"; name: string };

export type SetUpFacts = {
	bin(harness: HarnessName): string;
	profiles: readonly ProfileView[];
	toolPrograms: readonly string[];
};

export type Which = (program: string) => string | null;

export function notFound(program: string): string {
	return `Night Shift does not find ${program} on this computer, or it is set up already.`;
}

export function foundPrograms(facts: SetUpFacts, which: Which): FoundProgram[] {
	const profiled = new Set(
		facts.profiles.flatMap((p) => (isAgentProfile(p) ? [p.harness] : [])),
	);
	const agents = AGENT_HARNESSES.flatMap((harness): FoundProgram[] => {
		const program = facts.bin(harness);
		if (profiled.has(harness) || which(program) === null) return [];
		return [
			{
				kind: "agent",
				program,
				harness,
				label: HARNESS_CATALOG[harness].label,
			},
		];
	});
	const tooled = new Set(facts.toolPrograms);
	const tools = Object.entries(TOOL_PROGRAMS).flatMap(
		([program, label]): FoundProgram[] =>
			tooled.has(program) || which(program) === null
				? []
				: [{ kind: "tool", program, label }],
	);
	return [...agents, ...tools];
}

export function programToSetUp(
	found: readonly FoundProgram[],
	program: string,
): FoundProgram {
	const chosen = found.find((candidate) => candidate.program === program);
	if (!chosen) throw new Refusal("conflict", notFound(program));
	return chosen;
}

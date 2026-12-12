import { customAgentSlug, isCustomHarness } from "@nightshift/flows";
import {
	type AgentHarness,
	type AgentHarnessName,
	type HarnessName,
	shellQuote,
} from "../port";
import { HARNESS_FACTS } from "./facts-table";
import type { HarnessFacts, HarnessSetup } from "./harness-record";

export { shellQuote };

export type HarnessSetupFacts = HarnessSetup & { program: string };

export function harnessSetup(name: HarnessName): HarnessSetupFacts | null {
	const facts = HARNESS_FACTS[name];
	return facts.setup ? { ...facts.setup, program: facts.bin } : null;
}

function byHarness<T>(
	pick: (facts: HarnessFacts) => T,
): Record<HarnessName, T> {
	return Object.fromEntries(
		Object.entries(HARNESS_FACTS).map(([name, facts]) => [name, pick(facts)]),
	) as Record<HarnessName, T>;
}

export const HARNESS_LABELS: Record<HarnessName, string> = byHarness(
	(facts) => facts.label,
);

const HARNESS_TAKE_OVER: Record<
	HarnessName,
	((quotedSessionId: string) => string) | null
> = byHarness((facts) => facts.takeOver);

export function harnessLimitsTurns(name: AgentHarnessName): boolean {
	return !isCustomHarness(name) && HARNESS_FACTS[name].limitsTurns === true;
}

export function harnessContinuesOrFails(name: AgentHarnessName): boolean {
	return (
		!isCustomHarness(name) && HARNESS_FACTS[name].continuesOrFails === true
	);
}

export function harnessLabel(name: AgentHarnessName): string {
	return isCustomHarness(name) ? customAgentSlug(name) : HARNESS_LABELS[name];
}

export function harnessNoun(name: AgentHarnessName): string {
	return isCustomHarness(name)
		? `custom agent ${customAgentSlug(name)}`
		: `${HARNESS_LABELS[name]} harness`;
}

export function harnessFacts(
	name: HarnessName,
): Pick<AgentHarness, "label" | "takeOverCommand"> {
	const takeOver = HARNESS_TAKE_OVER[name];
	return {
		label: HARNESS_LABELS[name],
		takeOverCommand: (sessionId) =>
			takeOver ? takeOver(shellQuote(sessionId)) : null,
	};
}

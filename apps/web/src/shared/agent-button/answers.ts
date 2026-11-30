import type { BuiltinAgentId, BuiltinStatus } from "@nightshift/flows";

export function builtinSettingsSearch(agent: BuiltinAgentId): {
	section: string;
	agent: string;
} {
	return { section: "builtin", agent };
}

type Answers = NonNullable<BuiltinStatus["answers"]>;

export function answersLabel(
	answers: Answers,
	harnessLabel: (
		harness: Extract<Answers, { kind: "agent" }>["harness"],
	) => string,
): string {
	if (answers.profile) return answers.profile;
	const parts =
		answers.kind === "agent"
			? [harnessLabel(answers.harness), answers.model]
			: [answers.decider, answers.model];
	return parts.filter(Boolean).join(" · ");
}

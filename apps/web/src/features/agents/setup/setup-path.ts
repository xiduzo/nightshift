export type SetupPhase = "agent" | "decider" | "check" | "project";

export const SETUP_PATH: readonly { phase: SetupPhase; label: string }[] = [
	{ phase: "agent", label: "Agent" },
	{ phase: "decider", label: "Model" },
	{ phase: "check", label: "Check" },
	{ phase: "project", label: "Project" },
];

export type PathDone = Record<SetupPhase, boolean>;

export function pathDone(facts: {
	profiles: number;
	decider: { available: boolean; current: { chosen: boolean } } | undefined;
	checked: boolean;
	projects: number | undefined;
}): PathDone {
	return {
		agent: facts.profiles > 0,
		decider:
			facts.decider !== undefined &&
			(facts.decider.current.chosen || !facts.decider.available),
		check: facts.checked,
		project: (facts.projects ?? 0) > 0,
	};
}

export type PathStep = {
	phase: SetupPhase;
	label: string;
	state: "done" | "current" | "todo";
	done: boolean;
};

export function pathSteps(at: SetupPhase, done: PathDone): PathStep[] {
	return SETUP_PATH.map(({ phase, label }) => ({
		phase,
		label,
		done: done[phase],
		state: phase === at ? "current" : done[phase] ? "done" : "todo",
	}));
}

export function nextPhase(
	after: SetupPhase,
	done: PathDone,
): SetupPhase | null {
	const index = SETUP_PATH.findIndex((step) => step.phase === after);
	return (
		SETUP_PATH.slice(index + 1).find((step) => !done[step.phase])?.phase ?? null
	);
}

export function stepLine(at: SetupPhase): string {
	const index = SETUP_PATH.findIndex((step) => step.phase === at);
	return `Step ${index + 1} of ${SETUP_PATH.length}: ${SETUP_PATH[index]?.label ?? ""}`;
}

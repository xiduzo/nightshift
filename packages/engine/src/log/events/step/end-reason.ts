export const RUN_END_REASONS = [
	"finished",
	"guard.budget",
	"guard.turns",
	"guard.looping",
	"guard.idle",
	"guard.max_steps",
	"stop_time",
	"agent.usage_limit",
	"agent.network",
	"agent.signed_out",
	"stopped_by_person",
	"_OTHER",
] as const;

export type RunEndReason = (typeof RUN_END_REASONS)[number];

export type StepGuard = "budget" | "turns" | "looping" | "idle" | "max_steps";

const GUARD_ENDS = {
	budget: "guard.budget",
	turns: "guard.turns",
	looping: "guard.looping",
	idle: "guard.idle",
	max_steps: "guard.max_steps",
} as const satisfies Record<StepGuard, RunEndReason>;

export function guardEndReason(guard: StepGuard): RunEndReason {
	return GUARD_ENDS[guard];
}

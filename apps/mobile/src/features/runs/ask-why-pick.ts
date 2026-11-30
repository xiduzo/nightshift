import {
	type BuiltinStatus,
	deciderNameSchema,
	type ExplainRequest,
	effortSchema,
} from "@nightshift/flows";

export const DEFAULT = "default";

type Option = { value: string; label: string };

type ProfileRow = { name: string; harness?: string; decider?: string };

function defaultLabel(status: BuiltinStatus | undefined): string | null {
	const now = status?.answers;
	if (!now) return null;
	if (now.profile) return now.profile;
	return now.kind === "agent"
		? now.model
		: [now.decider, now.model].filter(Boolean).join(" · ");
}

export function answerOptions(
	status: BuiltinStatus | undefined,
	profiles: readonly ProfileRow[],
	deciders: readonly { name: string; label: string }[],
): Option[] {
	const label = defaultLabel(status);
	return [
		{ value: DEFAULT, label: label ? `Default · ${label}` : "Default" },
		...profiles
			.filter((profile) => profile.harness !== undefined)
			.map((profile) => ({
				value: `agent:${profile.name}`,
				label: profile.name,
			})),
		...profiles
			.filter((profile) => profile.decider !== undefined)
			.map((profile) => ({
				value: `model:${profile.name}`,
				label: profile.name,
			})),
		...deciders.map((decider) => ({
			value: `decider:${decider.name}`,
			label: decider.label,
		})),
	];
}

export const EFFORT_OPTIONS: Option[] = [
	{ value: DEFAULT, label: "Default" },
	...effortSchema.options.map((effort) => ({ value: effort, label: effort })),
];

export function takesEffort(
	answer: string,
	status: BuiltinStatus | undefined,
): boolean {
	if (answer === DEFAULT) return status?.answers?.kind === "agent";
	return answer.startsWith("agent:");
}

export function askWhyPick(
	answer: string,
	effortValue: string,
	status: BuiltinStatus | undefined,
): Omit<ExplainRequest, "runId"> {
	const parsed = effortSchema.safeParse(effortValue);
	const effort =
		parsed.success && takesEffort(answer, status)
			? { effort: parsed.data }
			: {};
	const [kind, ...rest] = answer.split(":");
	const name = rest.join(":");
	if (kind === "agent" && name) return { profile: name, ...effort };
	if (kind === "model" && name)
		return { modelAnswer: { kind: "model", profile: name } };
	if (kind === "decider") {
		const decider = deciderNameSchema.safeParse(name);
		return decider.success
			? { modelAnswer: { kind: "model", decider: decider.data } }
			: {};
	}
	const now = status?.answers;
	if (!("effort" in effort) || now?.kind !== "agent") return {};
	return now.profile !== null
		? { profile: now.profile, ...effort }
		: { harness: now.harness, model: now.model, ...effort };
}

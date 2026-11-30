import {
	type BuiltinAgentId,
	type BuiltinCheck,
	type BuiltinStatus,
	builtinAgent,
} from "@nightshift/flows";

type Answers = BuiltinCheck["answers"];

const MODEL_NAMES: Record<string, string> = {
	typesafe: "TypeSafe Jev",
	ollama: "Ollama",
	openrouter: "OpenRouter",
	openai: "OpenAI",
	compatible: "Your model server",
};

export function answeredBy(
	answers: Answers,
	agentName: (
		harness: Extract<NonNullable<Answers>, { kind: "agent" }>["harness"],
	) => string,
): string | null {
	if (!answers) return null;
	if (answers.kind === "agent") {
		return `${answers.profile ?? agentName(answers.harness)} · ${answers.model}`;
	}
	const name =
		answers.profile ?? MODEL_NAMES[answers.decider] ?? answers.decider;
	return `${name} · ${answers.model ?? "default model"}`;
}

export function answeredIn(ms: number): string {
	if (ms < 1_000) return "Answered in under 1 s";
	return `Answered in ${Math.round(ms / 1_000)} s`;
}

export function agentNames(ids: readonly BuiltinAgentId[]): string {
	const names = ids.map((id) => builtinAgent(id).name);
	if (names.length <= 1) return names[0] ?? "";
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export type CheckRow = {
	ids: BuiltinAgentId[];
	ask: BuiltinAgentId;
	answers: Answers;
	blocked: BuiltinCheck | null;
};

function sharedKey(status: BuiltinStatus): string | null {
	const { answers } = status;
	if (status.problem !== null || !answers) return null;
	if (builtinAgent(status.id).takes === "model") return null;
	return answers.kind === "agent"
		? ["agent", answers.profile, answers.harness, answers.model, answers.effort]
				.map(String)
				.join("|")
		: ["model", answers.profile, answers.decider, answers.model]
				.map(String)
				.join("|");
}

export function checkRows(statuses: readonly BuiltinStatus[]): CheckRow[] {
	const rows: CheckRow[] = [];
	const shared = new Map<string, CheckRow>();
	for (const status of statuses) {
		const key = sharedKey(status);
		const same = key === null ? undefined : shared.get(key);
		if (same) {
			same.ids.push(status.id);
			continue;
		}
		const row: CheckRow = {
			ids: [status.id],
			ask: status.id,
			answers: status.answers,
			blocked:
				status.problem === null
					? null
					: {
							id: status.id,
							ok: false,
							ms: 0,
							answers: status.answers,
							problem: status.problem,
						},
		};
		rows.push(row);
		if (key !== null) shared.set(key, row);
	}
	return rows;
}

export type CheckFix =
	| { kind: "agent" }
	| { kind: "model" }
	| { kind: "settings"; agent: BuiltinAgentId };

const SETUP_MODELS: readonly string[] = ["ollama", "typesafe"];

export function checkFix(
	result: Pick<BuiltinCheck, "id" | "ok" | "answers">,
): CheckFix | null {
	if (result.ok) return null;
	const { answers } = result;
	if (answers?.kind === "agent") return { kind: "agent" };
	if (
		answers?.kind === "model" &&
		answers.profile === undefined &&
		SETUP_MODELS.includes(answers.decider)
	) {
		return { kind: "model" };
	}
	if (!answers && builtinAgent(result.id).takes === "agent-with-tools") {
		return { kind: "agent" };
	}
	return { kind: "settings", agent: result.id };
}

export type CheckSummary = {
	checked: boolean;
	failed: number;
	total: number;
};

export function checkSummary(
	results: readonly (Pick<BuiltinCheck, "ok"> | null)[],
): CheckSummary {
	return {
		checked: results.length > 0 && results.every((result) => result !== null),
		failed: results.filter((result) => result?.ok === false).length,
		total: results.length,
	};
}

export function allAnswer(summary: CheckSummary): boolean {
	return summary.checked && summary.failed === 0;
}

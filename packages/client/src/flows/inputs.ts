import type { FlowInputDef, JsonValue } from "@nightshift/flows";

export type InputTexts = Record<string, string>;

export function inputProblem(
	input: Pick<FlowInputDef, "type">,
	text: string | undefined,
): string | null {
	if (!text || text.trim() === "") return null;
	if (input.type === "number") {
		return Number.isFinite(Number(text.trim()))
			? null
			: "Enter a number, for example 45.";
	}
	if (input.type !== "json") return null;
	try {
		JSON.parse(text);
		return null;
	} catch (error) {
		const reason = error instanceof Error ? error.message : "";
		return `Not valid JSON. ${reason}`.trim();
	}
}

export function isOptional(
	input: Pick<FlowInputDef, "type" | "required" | "default">,
): boolean {
	return (
		input.type !== "boolean" && (input.required !== true || !!input.default)
	);
}

export function missingInputs<T extends FlowInputDef>(
	inputs: readonly T[],
	values: InputTexts,
): T[] {
	return inputs.filter(
		(input) =>
			input.type !== "boolean" &&
			input.required === true &&
			!input.default &&
			(values[input.name]?.trim() ?? "") === "",
	);
}

export function filledInputs(
	inputs: readonly FlowInputDef[],
	values: InputTexts,
): Record<string, JsonValue> {
	const filled: Record<string, JsonValue> = {};
	for (const input of inputs) {
		const text = values[input.name]?.trim() ?? "";
		if (text === "") continue;
		switch (input.type) {
			case "json":
				filled[input.name] = JSON.parse(text) as JsonValue;
				break;
			case "number":
				filled[input.name] = Number(text);
				break;
			case "boolean":
				filled[input.name] = text === "true";
				break;
			default:
				filled[input.name] = text;
		}
	}
	return filled;
}

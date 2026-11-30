import {
	type AskForm,
	type Flow,
	type FlowNode,
	fitOutput,
	type JsonValue,
	NODE_FAMILY,
	typedOutput,
} from "@nightshift/flows";
import {
	dataProblem,
	outputDataProblem,
	schemaProblem,
} from "@nightshift/flows/json-schema";

export function normalizeOutputData(
	schema: Record<string, unknown>,
	data: unknown,
): unknown {
	if (typeof data !== "string" || dataProblem(schema, data) === null) {
		return data;
	}
	try {
		return JSON.parse(data);
	} catch {
		return data;
	}
}

const DATA_WORDS: Partial<Record<FlowNode["type"], string>> = {
	agent: "The agent's data",
	value: "The value",
	command: "The command's data",
	tool: "The tool's data",
	convert: "The converted data",
	"web-request": "The body of the answer",
};

function checkData(
	schema: Record<string, unknown>,
	data: unknown,
	type: FlowNode["type"],
): string | null {
	const invalid = schemaProblem(schema);
	if (invalid !== null) return invalid;
	if (data === undefined) {
		return type === "agent"
			? "The agent's step report has no data, but this node has an output schema."
			: "The step gave no data, but this node has an output schema.";
	}
	const problems = outputDataProblem(schema, data);
	if (problems === null) return null;
	return `${DATA_WORDS[type] ?? "The data of this step"} does not match the output schema: ${problems}.`;
}

export type OutputVerdict =
	| { kind: "holds" }
	| { kind: "warning"; message: string }
	| { kind: "broken"; outcome: "error" | "fail"; message: string };

export function outputVerdict(node: FlowNode, data: unknown): OutputVerdict {
	const typed = typedOutput(node);
	if (typed === null || typed.schema === undefined) return { kind: "holds" };
	const problem = checkData(typed.schema, data, node.type);
	if (problem === null) return { kind: "holds" };
	const valid = schemaProblem(typed.schema) === null;
	if (typed.inferred && valid) {
		return { kind: "warning", message: `${problem} ${INFERRED_HINT}` };
	}
	return {
		kind: "broken",
		outcome: valid && NODE_FAMILY[node.type] === "shape" ? "fail" : "error",
		message: problem,
	};
}

const INFERRED_HINT =
	"Night Shift took this shape from an earlier run. Confirm it or change it in the editor.";

export type FlowOutputsVerdict = {
	values: Record<string, JsonValue>;
	warnings: { output: string; message: string }[];
	broken: string | null;
};

export function flowOutputsVerdict(
	called: Pick<Flow, "outputs">,
	flowName: string,
	values: Readonly<Record<string, JsonValue>>,
): FlowOutputsVerdict {
	const verdict: FlowOutputsVerdict = {
		values: { ...values },
		warnings: [],
		broken: null,
	};
	for (const output of called.outputs ?? []) {
		if (output.type === undefined || !Object.hasOwn(values, output.name)) {
			continue;
		}
		const fitted = fitOutput(output, values[output.name] ?? null, dataProblem);
		if (fitted.ok) {
			if (!output.inferred) verdict.values[output.name] = fitted.value;
			continue;
		}
		const problem = `The output "${output.name}" of the flow "${flowName}" does not fit its type. ${capitalized(fitted.problem)}`;
		if (output.inferred) {
			verdict.warnings.push({
				output: output.name,
				message: `${problem} ${INFERRED_OUTPUT_HINT}`,
			});
		} else if (verdict.broken === null) {
			verdict.broken = problem;
		}
	}
	return verdict;
}

const INFERRED_OUTPUT_HINT =
	"Night Shift took this type from an earlier run. Confirm it or change it in that flow.";

function capitalized(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function askAnswerProblem(form: AskForm, data: unknown): string | null {
	if (data === undefined) return "Fill in the form to answer.";
	const problems = dataProblem(form.schema, data);
	return problems === null
		? null
		: `The answer does not match the form: ${problems}.`;
}

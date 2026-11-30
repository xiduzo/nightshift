import {
	type AskAttachment,
	type AskField,
	type AskForm,
	askFields,
	formDataProblem,
	isRecord,
	isSimpleForm,
	type JsonValue,
} from "@nightshift/flows";

export type AskValue = string | boolean | string[];
export type AskValues = Record<string, AskValue>;

export type AskOption = {
	name: string;
	label: string;
	description?: string;
	attachments?: AskAttachment[];
};

export function askFormFields(form: AskForm): AskField[] {
	return askFields(form.schema);
}

export function phoneCanAnswer(form: AskForm): boolean {
	return isSimpleForm(form.schema);
}

export function askOptions(form: AskForm, field: AskField): AskOption[] {
	if (form.choices?.field === field.name) return form.choices.items;
	return field.options.map((name) => ({ name, label: name }));
}

function startValue(field: AskField, given: JsonValue | undefined): AskValue {
	switch (field.kind) {
		case "text":
			return typeof given === "string" ? given : "";
		case "number":
			return typeof given === "number" ? String(given) : "";
		case "choice":
			return typeof given === "string" && field.options.includes(given)
				? given
				: "";
		case "choices":
			return Array.isArray(given)
				? given.filter(
						(one): one is string =>
							typeof one === "string" && field.options.includes(one),
					)
				: [];
		case "switch":
			return given === true;
		case "other":
			return given === undefined ? "" : JSON.stringify(given, null, 2);
	}
}

export function askStartValues(form: AskForm): AskValues {
	const prefill = isRecord(form.prefill) ? form.prefill : {};
	return Object.fromEntries(
		askFormFields(form).map((field) => [
			field.name,
			startValue(field, prefill[field.name]),
		]),
	);
}

function dataOf(
	field: AskField,
	value: AskValue | undefined,
): { data: JsonValue | undefined } | { problem: string } {
	switch (field.kind) {
		case "switch":
			return { data: value === true };
		case "choices":
			return { data: Array.isArray(value) ? value : [] };
		case "number": {
			const text = typeof value === "string" ? value.trim() : "";
			if (text === "") return { data: undefined };
			const number = Number(text);
			return Number.isFinite(number)
				? { data: number }
				: { problem: `"${field.label}" must be a number.` };
		}
		case "other": {
			const text = typeof value === "string" ? value.trim() : "";
			if (text === "") return { data: undefined };
			try {
				return { data: JSON.parse(text) as JsonValue };
			} catch {
				return { problem: `Check the format of "${field.label}".` };
			}
		}
		default: {
			const text = typeof value === "string" ? value : "";
			return { data: text.trim() === "" ? undefined : text };
		}
	}
}

export function askAnswerOf(
	form: AskForm,
	values: AskValues,
): { data: Record<string, JsonValue> } | { problem: string } {
	const data: Record<string, JsonValue> = {};
	for (const field of askFormFields(form)) {
		const own = dataOf(field, values[field.name]);
		if ("problem" in own) return own;
		if (own.data !== undefined) data[field.name] = own.data;
	}
	const problem = formDataProblem(form.schema, data);
	return problem === null ? { data } : { problem };
}

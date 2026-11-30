import { messageOf } from "@nightshift/refusal";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import { isRecord } from "./json";
import { FILE_FORMAT, RESERVED_DATA_KEYS } from "./shapes";

const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addFormat(FILE_FORMAT, true);
const compiled = new Map<string, ValidateFunction>();

function compile(schema: Record<string, unknown>): ValidateFunction {
	const key = JSON.stringify(schema);
	const known = compiled.get(key);
	if (known) return known;
	const validate = ajv.compile(schema);
	compiled.set(key, validate);
	return validate;
}

export function schemaProblem(schema: Record<string, unknown>): string | null {
	try {
		compile(schema);
		return null;
	} catch (error) {
		return `The output schema of this node is not a valid JSON Schema: ${messageOf(error)}`;
	}
}

export function dataProblem(
	schema: Record<string, unknown>,
	data: unknown,
): string | null {
	let validate: ValidateFunction;
	try {
		validate = compile(schema);
	} catch (error) {
		return messageOf(error);
	}
	if (validate(data)) return null;
	return ajv.errorsText(validate.errors, { dataVar: "data", separator: "; " });
}

export function outputDataProblem(
	schema: Record<string, unknown>,
	data: unknown,
): string | null {
	return dataProblem(schema, withoutReservedKeys(schema, data));
}

function withoutReservedKeys(
	schema: Record<string, unknown>,
	data: unknown,
): unknown {
	if (!isRecord(data)) {
		return data;
	}
	const named =
		typeof schema.properties === "object" && schema.properties !== null
			? Object.keys(schema.properties)
			: [];
	const extra = RESERVED_DATA_KEYS.filter(
		(key) => key in data && !named.includes(key),
	);
	if (extra.length === 0) return data;
	const kept: Record<string, unknown> = { ...data };
	for (const key of extra) delete kept[key];
	return kept;
}

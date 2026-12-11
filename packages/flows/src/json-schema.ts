import { messageOf } from "@nightshift/refusal";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import { isRecord } from "./json";
import { FILE_FORMAT, RESERVED_DATA_KEYS } from "./shapes";

const SCHEMAS_KEPT = 200;

let ajv = newValidator();
let compiled = new Map<string, ValidateFunction>();

function newValidator(): Ajv2020 {
	const validator = new Ajv2020({ allErrors: true, strict: false });
	validator.addFormat(FILE_FORMAT, true);
	return validator;
}

function compile(schema: Record<string, unknown>): ValidateFunction {
	const key = JSON.stringify(schema);
	const known = compiled.get(key);
	if (known) return known;
	if (compiled.size >= SCHEMAS_KEPT) {
		ajv = newValidator();
		compiled = new Map();
	}
	const validate = compileNew(schema);
	compiled.set(key, validate);
	return validate;
}

function compileNew(schema: Record<string, unknown>): ValidateFunction {
	try {
		return ajv.compile(schema);
	} catch (error) {
		ajv.removeSchema(schema);
		throw error;
	}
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

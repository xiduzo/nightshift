import type { JsonValue } from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";

import { ConvertProblem } from "./problem";

export function readYaml(text: string): JsonValue {
	let parsed: unknown;
	try {
		parsed = Bun.YAML.parse(text);
	} catch (error) {
		throw new ConvertProblem(`The YAML is not valid: ${messageOf(error)}`);
	}
	return parsed === undefined
		? null
		: (JSON.parse(JSON.stringify(parsed)) as JsonValue);
}

export function writeYaml(value: JsonValue): string {
	return Bun.YAML.stringify(value, null, 2);
}

import type { JsonValue } from "@nightshift/flows";
import { isRecord } from "@nightshift/flows";

export class ConvertProblem extends Error {
	override name = "ConvertProblem";
}

export function recordsOf(
	value: JsonValue,
	format: string,
): Record<string, JsonValue>[] {
	if (
		!Array.isArray(value) ||
		!value.every((entry): entry is Record<string, JsonValue> => isRecord(entry))
	) {
		throw new ConvertProblem(
			`${format} needs a list of records, such as [{"name": "Ann", "city": "Oslo"}].`,
		);
	}
	return value;
}

export function columnsOf(
	records: readonly Record<string, JsonValue>[],
): string[] {
	const columns = new Set<string>();
	for (const record of records) {
		for (const key of Object.keys(record)) columns.add(key);
	}
	return [...columns];
}

export function cellText(value: JsonValue | undefined): string {
	if (value === undefined || value === null) return "";
	if (typeof value === "string") return value;
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
}

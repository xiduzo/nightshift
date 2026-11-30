import type { Database } from "@nightshift/db";
import { keptVariable, run } from "@nightshift/db/schema";
import type { Flow, JsonValue } from "@nightshift/flows";
import { asDate, instant } from "@nightshift/time";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

export type KeptValue = {
	name: string;
	value: JsonValue;
	runId: string;
	updatedAt: number;
};

export type KeptFlow = { spaceId: string; projectId: string; flowName: string };

export function keptNames(flow: Pick<Flow, "variables">): Set<string> {
	return new Set(
		(flow.variables ?? [])
			.filter((variable) => variable.keep !== undefined)
			.map((variable) => variable.name),
	);
}

function parse(value: string): JsonValue {
	try {
		return JSON.parse(value) as JsonValue;
	} catch {
		return null;
	}
}

export async function listKeptValues(
	db: Database,
	flow: KeptFlow,
): Promise<KeptValue[]> {
	const rows = await db
		.select()
		.from(keptVariable)
		.where(
			and(
				eq(keptVariable.spaceId, flow.spaceId),
				eq(keptVariable.projectId, flow.projectId),
				eq(keptVariable.flowName, flow.flowName),
			),
		)
		.orderBy(asc(keptVariable.name));
	return rows.map((row) => ({
		name: row.name,
		value: parse(row.value),
		runId: row.runId,
		updatedAt: instant(row.updatedAt),
	}));
}

export async function keptValues(
	db: Database,
	flow: KeptFlow,
): Promise<Record<string, JsonValue>> {
	const values: Record<string, JsonValue> = {};
	for (const kept of await listKeptValues(db, flow)) {
		values[kept.name] = kept.value;
	}
	return values;
}

export function saveKeptOfStep(
	db: Database,
	step: {
		runId: string;
		stepId: string;
		flowName: string;
		names: readonly string[];
		variables: Readonly<Record<string, JsonValue>>;
	},
): BatchItem<"sqlite">[] {
	const { runId, stepId, flowName } = step;
	const spaceId = sql<string>`(select ${run.spaceId} from ${run} where ${run.id} = ${runId})`;
	const projectId = sql<string>`(select ${run.projectId} from ${run} where ${run.id} = ${runId})`;
	return step.names.flatMap((name) => {
		const value = step.variables[name];
		if (value === undefined) return [];
		const json = JSON.stringify(value);
		return [
			db
				.insert(keptVariable)
				.values({
					spaceId,
					projectId,
					flowName,
					name,
					value: json,
					runId,
					stepId,
				})
				.onConflictDoUpdate({
					target: [
						keptVariable.projectId,
						keptVariable.flowName,
						keptVariable.name,
					],
					set: {
						value: json,
						runId,
						stepId,
						spaceId,
						updatedAt: sql`(cast(unixepoch('subsecond') * 1000 as integer))`,
					},
				}),
		];
	});
}

export type KeptWrite = {
	flow: KeptFlow;
	values: Readonly<Record<string, JsonValue>>;
	runId: string;
	stepId: string;
	at: number;
};

export function saveKeptWrites(
	db: Database,
	writes: readonly KeptWrite[],
): BatchItem<"sqlite">[] {
	return writes.flatMap((write) =>
		Object.entries(write.values).map(([name, value]) => {
			const json = JSON.stringify(value);
			const updatedAt = asDate(write.at);
			return db
				.insert(keptVariable)
				.values({
					...write.flow,
					name,
					value: json,
					runId: write.runId,
					stepId: write.stepId,
					updatedAt,
				})
				.onConflictDoUpdate({
					target: [
						keptVariable.projectId,
						keptVariable.flowName,
						keptVariable.name,
					],
					set: {
						value: json,
						runId: write.runId,
						stepId: write.stepId,
						spaceId: write.flow.spaceId,
						updatedAt,
					},
					setWhere: lt(keptVariable.updatedAt, updatedAt),
				});
		}),
	);
}

export async function resetKeptValue(
	db: Database,
	flow: KeptFlow,
	name: string,
): Promise<void> {
	await db
		.delete(keptVariable)
		.where(
			and(
				eq(keptVariable.spaceId, flow.spaceId),
				eq(keptVariable.projectId, flow.projectId),
				eq(keptVariable.flowName, flow.flowName),
				eq(keptVariable.name, name),
			),
		);
}

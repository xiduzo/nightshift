import type { Database } from "@nightshift/db";
import { nodeMemory, run } from "@nightshift/db/schema";
import { type JsonValue, MAX_MEMORY_KEYS } from "@nightshift/flows";
import { asDate, instant } from "@nightshift/time";
import { and, desc, eq, lt, max, or, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

export type MemoryAt = {
	spaceId: string;
	projectId: string;
	rootFlow: string;
	nodePath: string;
	scope: string;
};

export type Remembered = { hash: string | null; value: JsonValue | null };

export type StepMemory = {
	rootFlow: string;
	nodePath: string;
	scope: string;
	items?: Record<string, string>;
	value?: JsonValue;
};

export type NodeMemory = {
	node: string;
	scope: string;
	keys: number;
	value?: JsonValue;
	runId: string;
	updatedAt: number;
};

export type MemoryFlow = {
	spaceId: string;
	projectId: string;
	flowName: string;
};

function parse(value: string | null): JsonValue | null {
	if (value === null) return null;
	try {
		return JSON.parse(value) as JsonValue;
	} catch {
		return null;
	}
}

export async function readMemory(
	db: Database,
	at: MemoryAt,
): Promise<Map<string, Remembered>> {
	const rows = await db
		.select({
			itemKey: nodeMemory.itemKey,
			hash: nodeMemory.hash,
			value: nodeMemory.value,
		})
		.from(nodeMemory)
		.where(
			and(
				eq(nodeMemory.spaceId, at.spaceId),
				eq(nodeMemory.projectId, at.projectId),
				eq(nodeMemory.rootFlow, at.rootFlow),
				eq(nodeMemory.nodePath, at.nodePath),
				eq(nodeMemory.scope, at.scope),
			),
		);
	return new Map(
		rows.map((row) => [
			row.itemKey,
			{ hash: row.hash, value: parse(row.value) },
		]),
	);
}

function rowsOf(
	memory: StepMemory,
): { itemKey: string; hash: string | null; value: string | null }[] {
	if (memory.value !== undefined) {
		return [{ itemKey: "", hash: null, value: JSON.stringify(memory.value) }];
	}
	return Object.entries(memory.items ?? {}).map(([itemKey, hash]) => ({
		itemKey,
		hash,
		value: null,
	}));
}

const memoryKey = [
	nodeMemory.projectId,
	nodeMemory.rootFlow,
	nodeMemory.nodePath,
	nodeMemory.scope,
	nodeMemory.itemKey,
];

function capOf(
	db: Database,
	projectId: string | SQL<string>,
	memory: Pick<StepMemory, "rootFlow" | "nodePath">,
): BatchItem<"sqlite"> {
	const ofNode = sql`${nodeMemory.projectId} = ${projectId} and ${nodeMemory.rootFlow} = ${memory.rootFlow} and ${nodeMemory.nodePath} = ${memory.nodePath}`;
	return db
		.delete(nodeMemory)
		.where(
			sql`rowid in (select rowid from ${nodeMemory} where ${ofNode} order by ${nodeMemory.updatedAt} desc, rowid desc limit -1 offset ${MAX_MEMORY_KEYS})`,
		);
}

export function saveMemoryOfStep(
	db: Database,
	step: { runId: string; stepId: string; memory: StepMemory },
): BatchItem<"sqlite">[] {
	const { runId, stepId, memory } = step;
	const rows = rowsOf(memory);
	if (rows.length === 0) return [];
	const spaceId = sql<string>`(select ${run.spaceId} from ${run} where ${run.id} = ${runId})`;
	const projectId = sql<string>`(select ${run.projectId} from ${run} where ${run.id} = ${runId})`;
	const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
	return [
		...rows.map((row) =>
			db
				.insert(nodeMemory)
				.values({
					spaceId,
					projectId,
					rootFlow: memory.rootFlow,
					nodePath: memory.nodePath,
					scope: memory.scope,
					...row,
					runId,
					stepId,
				})
				.onConflictDoUpdate({
					target: memoryKey,
					set: {
						hash: row.hash,
						value: row.value,
						runId,
						stepId,
						spaceId,
						updatedAt: now,
					},
				}),
		),
		capOf(db, projectId, memory),
	];
}

export type MemoryWrite = {
	spaceId: string;
	projectId: string;
	memory: StepMemory;
	runId: string;
	stepId: string;
	at: number;
};

export function saveMemoryWrites(
	db: Database,
	writes: readonly MemoryWrite[],
): BatchItem<"sqlite">[] {
	return writes.flatMap((write) => {
		const updatedAt = asDate(write.at);
		const rows = rowsOf(write.memory);
		if (rows.length === 0) return [];
		return [
			...rows.map((row) =>
				db
					.insert(nodeMemory)
					.values({
						spaceId: write.spaceId,
						projectId: write.projectId,
						rootFlow: write.memory.rootFlow,
						nodePath: write.memory.nodePath,
						scope: write.memory.scope,
						...row,
						runId: write.runId,
						stepId: write.stepId,
						updatedAt,
					})
					.onConflictDoUpdate({
						target: memoryKey,
						set: {
							hash: row.hash,
							value: row.value,
							runId: write.runId,
							stepId: write.stepId,
							spaceId: write.spaceId,
							updatedAt,
						},
						setWhere: lt(nodeMemory.updatedAt, updatedAt),
					}),
			),
			capOf(db, write.projectId, write.memory),
		];
	});
}

export async function listMemory(
	db: Database,
	flow: MemoryFlow,
): Promise<NodeMemory[]> {
	const ofFlow = and(
		eq(nodeMemory.spaceId, flow.spaceId),
		eq(nodeMemory.projectId, flow.projectId),
		eq(nodeMemory.rootFlow, flow.flowName),
	);
	const groups = await db
		.select({
			node: nodeMemory.nodePath,
			scope: nodeMemory.scope,
			keys: sql<number>`count(*)`,
			updatedAt: max(nodeMemory.updatedAt),
		})
		.from(nodeMemory)
		.where(ofFlow)
		.groupBy(nodeMemory.nodePath, nodeMemory.scope)
		.orderBy(nodeMemory.nodePath, nodeMemory.scope);
	const latest = await Promise.all(
		groups.map(async (group) => {
			const [row] = await db
				.select({
					itemKey: nodeMemory.itemKey,
					value: nodeMemory.value,
					runId: nodeMemory.runId,
					updatedAt: nodeMemory.updatedAt,
				})
				.from(nodeMemory)
				.where(
					and(
						ofFlow,
						eq(nodeMemory.nodePath, group.node),
						eq(nodeMemory.scope, group.scope),
					),
				)
				.orderBy(desc(nodeMemory.updatedAt))
				.limit(1);
			return row;
		}),
	);
	return groups.flatMap((group, index) => {
		const row = latest[index];
		if (!row) return [];
		return [
			{
				node: group.node,
				scope: group.scope,
				keys: Number(group.keys),
				...(row.value !== null ? { value: parse(row.value) } : {}),
				runId: row.runId,
				updatedAt: instant(row.updatedAt),
			},
		];
	});
}

export async function forgetMemory(
	db: Database,
	flow: MemoryFlow,
	node: string,
	scope?: string,
): Promise<void> {
	const inside = `${node}/`;
	await db
		.delete(nodeMemory)
		.where(
			and(
				eq(nodeMemory.spaceId, flow.spaceId),
				eq(nodeMemory.projectId, flow.projectId),
				eq(nodeMemory.rootFlow, flow.flowName),
				or(
					eq(nodeMemory.nodePath, node),
					sql`substr(${nodeMemory.nodePath}, 1, length(${inside})) = ${inside}`,
				),
				scope === undefined ? undefined : eq(nodeMemory.scope, scope),
			),
		);
}

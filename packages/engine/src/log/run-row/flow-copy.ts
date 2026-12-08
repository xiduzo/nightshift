import { createHash } from "node:crypto";
import type { Database } from "@nightshift/db";
import { flowCopy, run } from "@nightshift/db/schema";
import { and, eq, getColumns, notInArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

type RunFlowTexts = { flow: string; bodyFlows: string };

type FlowHashes = { flowHash: string; bodyFlowsHash: string };

export function flowCopyHash(json: string): string {
	return createHash("sha3-256").update(json).digest("hex");
}

function storedFlows<R extends RunFlowTexts>(
	row: R,
): Omit<R, keyof RunFlowTexts> & FlowHashes {
	const { flow, bodyFlows, ...rest } = row;
	return {
		...rest,
		flowHash: flowCopyHash(flow),
		bodyFlowsHash: flowCopyHash(bodyFlows),
	};
}

export function saveFlowCopies(
	db: Database,
	copies: readonly { hash: string; json: string }[],
) {
	return db
		.insert(flowCopy)
		.values([...copies])
		.onConflictDoNothing();
}

function copiesOf(rows: readonly RunFlowTexts[]) {
	const copies = new Map<string, string>();
	for (const row of rows) {
		for (const json of [row.flow, row.bodyFlows]) {
			copies.set(flowCopyHash(json), json);
		}
	}
	return [...copies].map(([hash, json]) => ({ hash, json }));
}

export type RunRowInsert = Omit<typeof run.$inferInsert, keyof FlowHashes> &
	RunFlowTexts;

export function runRowInserts(db: Database, rows: readonly RunRowInsert[]) {
	return [
		saveFlowCopies(db, copiesOf(rows)),
		db.insert(run).values(rows.map(storedFlows)),
	] as const;
}

export function forgetUnusedFlowCopies(db: Database) {
	return db
		.delete(flowCopy)
		.where(
			and(
				notInArray(flowCopy.hash, db.select({ hash: run.flowHash }).from(run)),
				notInArray(
					flowCopy.hash,
					db.select({ hash: run.bodyFlowsHash }).from(run),
				),
			),
		);
}

const calledCopy = alias(flowCopy, "called_copy");
const {
	flowHash: _flowHash,
	bodyFlowsHash: _bodyFlowsHash,
	...runColumns
} = getColumns(run);

export const RUN_ROW = {
	...runColumns,
	flow: flowCopy.json,
	bodyFlows: calledCopy.json,
};

export function selectRunRows(db: Database) {
	return db
		.select(RUN_ROW)
		.from(run)
		.innerJoin(flowCopy, eq(flowCopy.hash, run.flowHash))
		.innerJoin(calledCopy, eq(calledCopy.hash, run.bodyFlowsHash));
}

export function selectRunFlows(db: Database) {
	return db
		.select({ flow: flowCopy.json, bodyFlows: calledCopy.json })
		.from(run)
		.innerJoin(flowCopy, eq(flowCopy.hash, run.flowHash))
		.innerJoin(calledCopy, eq(calledCopy.hash, run.bodyFlowsHash));
}

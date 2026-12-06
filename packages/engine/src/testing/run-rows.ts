import type { Database } from "@nightshift/db";
import { flowCopy, run } from "@nightshift/db/schema";
import { eq } from "drizzle-orm";
import {
	flowCopyHash,
	type RunRowInsert,
	runRowInserts,
	selectRunRows,
} from "../log/run-row/flow-copy";

type TestRunRow = Omit<RunRowInsert, "bodyFlows"> & { bodyFlows?: string };

export async function insertRunRows(
	db: Database,
	rows: TestRunRow | readonly TestRunRow[],
): Promise<void> {
	const list = (Array.isArray(rows) ? rows : [rows]).map((row: TestRunRow) => ({
		...row,
		bodyFlows: row.bodyFlows ?? "{}",
	}));
	await db.batch(runRowInserts(db, list));
}

export async function replaceRunFlows(
	db: Database,
	runId: string,
	flows: { flow?: string; bodyFlows?: string },
): Promise<void> {
	const [row] = await selectRunRows(db).where(eq(run.id, runId));
	if (!row) throw new Error(`no run ${runId}`);
	const flow = flows.flow ?? row.flow;
	const bodyFlows = flows.bodyFlows ?? row.bodyFlows;
	await db.batch([
		db
			.insert(flowCopy)
			.values([
				{ hash: flowCopyHash(flow), json: flow },
				{ hash: flowCopyHash(bodyFlows), json: bodyFlows },
			])
			.onConflictDoNothing(),
		db
			.update(run)
			.set({
				flowHash: flowCopyHash(flow),
				bodyFlowsHash: flowCopyHash(bodyFlows),
			})
			.where(eq(run.id, runId)),
	]);
}

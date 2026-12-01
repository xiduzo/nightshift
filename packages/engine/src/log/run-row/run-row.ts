import type { Database } from "@nightshift/db";
import { event, run, step } from "@nightshift/db/schema";
import { isRecord } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { RunFallbacks, RunPlan } from "../../contract";
import type { LoggedEvent } from "../events";

export type RunRow = typeof run.$inferSelect;

function stringsOf(text: string | null): Record<string, string> {
	if (!text) return {};
	try {
		const parsed: unknown = JSON.parse(text);
		if (!isRecord(parsed)) {
			return {};
		}
		return Object.fromEntries(
			Object.entries(parsed).filter(
				(entry): entry is [string, string] => typeof entry[1] === "string",
			),
		);
	} catch {
		return {};
	}
}

export const OLDER_RUN =
	"This run is from an older version of Night Shift. Start the flow again.";

export function runDeviceId(row: Pick<RunRow, "deviceId">): string {
	if (row.deviceId === null) throw new Refusal("conflict", OLDER_RUN);
	return row.deviceId;
}

export function planOf(
	row: Pick<RunRow, "deviceId" | "deviceNames" | "startedBy"> &
		Partial<Pick<RunRow, "fallbacks">>,
): RunPlan {
	const names = stringsOf(row.deviceNames);
	const id = runDeviceId(row);
	const name = names[id];
	if (name === undefined) throw new Refusal("conflict", OLDER_RUN);
	return {
		device: { id, name },
		devices: Object.fromEntries(
			Object.entries(names).map(([each, named]) => [
				each,
				{ id: each, name: named },
			]),
		),
		personId: row.startedBy,
		...(row.fallbacks
			? { fallbacks: JSON.parse(row.fallbacks) as RunFallbacks }
			: {}),
	};
}

export type PlacedRun = {
	id: string;
	spaceId: string;
	projectId: string;
	walkerId: string;
	plan: RunPlan;
};

export function placedRun(row: RunRow): PlacedRun {
	return {
		id: row.id,
		spaceId: row.spaceId,
		projectId: row.projectId,
		walkerId: row.walkerId,
		plan: planOf(row),
	};
}

export function planColumns(
	plan: RunPlan,
): Pick<RunRow, "deviceId" | "deviceNames" | "startedBy" | "fallbacks"> {
	const names = Object.fromEntries(
		[plan.device, ...Object.values(plan.devices)].map((at) => [at.id, at.name]),
	);
	return {
		deviceId: plan.device.id,
		deviceNames: JSON.stringify(names),
		startedBy: plan.personId,
		fallbacks: plan.fallbacks ? JSON.stringify(plan.fallbacks) : null,
	};
}

export const RUN_NOT_FOUND = "Night Shift cannot find this run.";

export async function getRunRow(db: Database, runId: string): Promise<RunRow> {
	const [row] = await db.select().from(run).where(eq(run.id, runId));
	if (!row) throw new Refusal("not-found", RUN_NOT_FOUND);
	return row;
}

export async function spaceOfRun(
	db: Database,
	runId: string,
): Promise<string | null> {
	const [row] = await db
		.select({ spaceId: run.spaceId })
		.from(run)
		.where(eq(run.id, runId));
	return row?.spaceId ?? null;
}

export async function hasRunRow(db: Database, runId: string): Promise<boolean> {
	const [row] = await db
		.select({ id: run.id })
		.from(run)
		.where(eq(run.id, runId));
	return row !== undefined;
}

export async function applyWalkerMoves(
	db: Database,
	events: readonly LoggedEvent[],
): Promise<void> {
	const runIds = events.flatMap((e) =>
		e.type === "WalkerMoved" && e.runId ? [e.runId] : [],
	);
	if (runIds.length > 0) await followWalkerMoves(db, runIds);
}

export function followWalkerMoves(db: Database, runIds: readonly string[]) {
	const latestTo = sql<string>`(select json_extract(${event.payload}, '$.to') from ${event} where ${event.runId} = ${run.id} and ${event.type} = 'WalkerMoved' order by ${event.seq} desc limit 1)`;
	return db
		.update(run)
		.set({
			walkerId: latestTo,
		})
		.where(
			and(
				inArray(run.id, [...runIds]),
				sql`${latestTo} is not null`,
				sql`${run.walkerId} is not ${latestTo}`,
			),
		);
}

export async function runsArriving(
	db: Database,
	here: readonly string[],
	among?: readonly string[],
): Promise<string[]> {
	if (here.length === 0 || among?.length === 0) return [];
	const lastMove = sql`(select max(w.seq) from ${event} w where w.run_id = ${run.id} and w.type = 'WalkerMoved')`;
	const rows = await db
		.select({ id: run.id })
		.from(run)
		.where(
			and(
				among ? inArray(run.id, [...among]) : undefined,
				inArray(run.walkerId, [...here]),
				sql`(select json_extract(m.payload, '$.to') from ${event} m where m.seq = ${lastMove}) in ${[...here]}`,
				sql`not exists (select 1 from ${event} a where a.run_id = ${run.id} and a.walker_id in ${[...here]} and a.seq > ${lastMove})`,
			),
		);
	return rows.map((r) => r.id);
}

export async function runIdsOfProject(
	db: Database,
	projectId: string,
): Promise<string[]> {
	const rows = await db
		.select({ id: run.id })
		.from(run)
		.where(eq(run.projectId, projectId));
	return rows.map((r) => r.id);
}

export async function lastRunDevice(
	db: Database,
	projectId: string,
): Promise<string | null> {
	const [row] = await db
		.select({ deviceId: run.deviceId, walkerId: run.walkerId })
		.from(run)
		.where(eq(run.projectId, projectId))
		.orderBy(desc(run.createdAt), desc(run.id))
		.limit(1);
	return row ? runDeviceId(row) : null;
}

export async function runIdsWalkedBy(
	db: Database,
	walkerId: string,
): Promise<string[]> {
	const rows = await db
		.select({ id: run.id })
		.from(run)
		.where(eq(run.walkerId, walkerId));
	return rows.map((r) => r.id);
}

export async function stepIdsOfRun(
	db: Database,
	runId: string,
): Promise<string[]> {
	const rows = await db
		.select({ id: step.id })
		.from(step)
		.where(eq(step.runId, runId));
	return rows.map((s) => s.id);
}

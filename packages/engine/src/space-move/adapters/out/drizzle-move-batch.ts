import type { Database } from "@nightshift/db";
import {
	agentSession,
	answerCost,
	clone,
	event,
	keptVariable,
	nodeMemory,
	project,
	run,
	step,
} from "@nightshift/db/schema";
import {
	and,
	eq,
	exists,
	gt,
	inArray,
	isNull,
	lt,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { type AnySQLiteColumn, alias } from "drizzle-orm/sqlite-core";
import { personFieldTypes } from "../../../log";
import type { RowMove } from "../../domain/move";

export type SpaceMoveBatch = [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]];

export async function spaceMoveBatch(
	db: Database,
	move: RowMove,
): Promise<SpaceMoveBatch> {
	const { from, to } = move;
	const persons = Object.entries(move.personMap ?? {}).filter(
		([local, there]) => local !== there,
	);
	const sources = Object.keys(move.projectMap);
	const pairs = Object.entries(move.projectMap);
	const kept = pairs.filter(([source, target]) => source === target);
	const merged = pairs.filter(([source, target]) => source !== target);
	const keptIds = kept.map(([source]) => source);
	if (move.runsOf !== undefined && merged.length > 0) {
		throw new Error("A move of one Walker's runs keeps every Project's id.");
	}
	const ofMovedProjects = and(
		eq(run.spaceId, from),
		inArray(run.projectId, sources),
		move.runsOf === undefined ? undefined : eq(run.walkerId, move.runsOf),
	);

	const rows = new Map(
		(await db.select().from(project).where(inArray(project.id, sources))).map(
			(row) => [row.id, row],
		),
	);
	for (const source of sources) {
		if (rows.get(source)?.spaceId !== from) {
			throw new Error(`The project ${source} is not in the Space ${from}.`);
		}
	}
	const targets = new Map(
		(
			await db
				.select()
				.from(project)
				.where(
					inArray(
						project.id,
						merged.map(([, target]) => target),
					),
				)
		).map((row) => [row.id, row]),
	);
	for (const [source, target] of merged) {
		if (Object.hasOwn(move.projectMap, target)) {
			throw new Error(`The project ${target} both moves and takes a move.`);
		}
		const row = targets.get(target);
		if (row && row.spaceId !== to) {
			throw new Error(`The project ${target} is not in the Space ${to}.`);
		}
		const remote = rows.get(source)?.remote ?? null;
		if (row && row.remote !== null && row.remote !== remote) {
			throw new Error(
				`The project ${source} cannot take the place of ${target}: their remotes differ.`,
			);
		}
	}

	const movedRuns = db.select({ id: run.id }).from(run).where(ofMovedProjects);
	const moving = (e: {
		spaceId: AnySQLiteColumn;
		runId: AnySQLiteColumn;
		payload: AnySQLiteColumn;
	}): SQL =>
		sql`coalesce(${and(
			eq(e.spaceId, from),
			or(
				inArray(e.runId, movedRuns),
				and(
					isNull(e.runId),
					inArray(sql`json_extract(${e.payload}, '$.projectId')`, sources),
				),
			),
		)}, 0)`;
	const other = alias(event, "other_event");

	const statements: BatchItem<"sqlite">[] = [];

	const added = new Set<string>();
	for (const [source, target] of merged) {
		const row = rows.get(source);
		if (!row || targets.has(target) || added.has(target)) continue;
		added.add(target);
		statements.push(
			db
				.insert(project)
				.values({
					id: target,
					spaceId: to,
					name: row.name,
					remote: null,
					folder: row.folder,
					createdAt: row.createdAt,
					removedAt: row.removedAt,
				})
				.onConflictDoNothing(),
		);
	}

	if (move.walkerId !== undefined) {
		const walker = move.walkerId;
		const order = db
			.select({
				seq: other.seq,
				rank: sql<number>`row_number() over (order by ${other.seq})`.as("rank"),
			})
			.from(other)
			.where(and(eq(other.walkerId, walker), sql`${moving(other)}`))
			.as("moving_order");
		statements.push(
			db
				.update(event)
				.set({ walkerSeq: sql`-${order.rank}` })
				.from(order)
				.where(eq(event.seq, order.seq)),
			db
				.update(event)
				.set({
					walkerSeq: sql`(${db
						.select({ latest: sql`coalesce(max(${other.walkerSeq}), 0)` })
						.from(other)
						.where(
							and(eq(other.walkerId, walker), sql`not ${moving(other)}`),
						)}) - ${event.walkerSeq}`,
				})
				.where(and(eq(event.walkerId, walker), lt(event.walkerSeq, 0))),
		);
	}

	if (persons.length > 0) {
		const locals = persons.map(([local]) => local);
		const cases = sql.join(
			persons.map(([local, there]) => sql`when ${local} then ${there}`),
			sql` `,
		);
		for (const [field, types] of personFieldTypes()) {
			const path = `$.${field}`;
			const value = sql`json_extract(${event.payload}, ${path})`;
			statements.push(
				db
					.update(event)
					.set({
						payload: sql`json_set(${event.payload}, ${path}, case ${value} ${cases} end)`,
					})
					.where(
						and(
							inArray(event.type, types),
							inArray(value, locals),
							moving(event),
						),
					),
			);
		}
	}

	statements.push(
		db.update(event).set({ spaceId: to }).where(moving(event)),
		...merged.map(([source, target]) =>
			db
				.update(event)
				.set({
					payload: sql`json_set(${event.payload}, '$.projectId', ${target})`,
				})
				.where(
					and(
						eq(event.spaceId, to),
						eq(sql`json_extract(${event.payload}, '$.projectId')`, source),
					),
				),
		),
		db.update(step).set({ spaceId: to }).where(inArray(step.runId, movedRuns)),
		db
			.update(agentSession)
			.set({ spaceId: to })
			.where(inArray(agentSession.runId, movedRuns)),
		db
			.update(clone)
			.set({ spaceId: to })
			.where(inArray(clone.projectId, keptIds)),
		db
			.update(keptVariable)
			.set({ spaceId: to })
			.where(inArray(keptVariable.projectId, keptIds)),
		db
			.update(nodeMemory)
			.set({ spaceId: to })
			.where(inArray(nodeMemory.projectId, keptIds)),
	);

	const otherClone = alias(clone, "other_clone");
	const otherKept = alias(keptVariable, "other_kept");
	const sameKept = (projectId: string, newer: boolean) =>
		exists(
			db
				.select({ one: sql`1` })
				.from(otherKept)
				.where(
					and(
						eq(otherKept.projectId, projectId),
						eq(otherKept.flowName, sql.raw(`"kept_variable"."flow_name"`)),
						eq(otherKept.name, sql.raw(`"kept_variable"."name"`)),
						newer
							? gt(otherKept.updatedAt, sql.raw(`"kept_variable"."updated_at"`))
							: undefined,
					),
				),
		);
	const otherMemory = alias(nodeMemory, "other_memory");
	const sameMemory = (projectId: string, newer: boolean) =>
		exists(
			db
				.select({ one: sql`1` })
				.from(otherMemory)
				.where(
					and(
						eq(otherMemory.projectId, projectId),
						eq(otherMemory.rootFlow, sql.raw(`"node_memory"."root_flow"`)),
						eq(otherMemory.nodePath, sql.raw(`"node_memory"."node_path"`)),
						eq(otherMemory.scope, sql.raw(`"node_memory"."scope"`)),
						eq(otherMemory.itemKey, sql.raw(`"node_memory"."item_key"`)),
						newer
							? gt(otherMemory.updatedAt, sql.raw(`"node_memory"."updated_at"`))
							: undefined,
					),
				),
		);
	for (const [source, target] of merged) {
		statements.push(
			db
				.delete(clone)
				.where(
					and(
						eq(clone.projectId, source),
						inArray(
							clone.deviceId,
							db
								.select({ deviceId: otherClone.deviceId })
								.from(otherClone)
								.where(eq(otherClone.projectId, target)),
						),
					),
				),
			db
				.update(clone)
				.set({ spaceId: to, projectId: target })
				.where(eq(clone.projectId, source)),
			db
				.delete(keptVariable)
				.where(and(eq(keptVariable.projectId, target), sameKept(source, true))),
			db
				.delete(keptVariable)
				.where(
					and(eq(keptVariable.projectId, source), sameKept(target, false)),
				),
			db
				.update(keptVariable)
				.set({ spaceId: to, projectId: target })
				.where(eq(keptVariable.projectId, source)),
			db
				.delete(nodeMemory)
				.where(and(eq(nodeMemory.projectId, target), sameMemory(source, true))),
			db
				.delete(nodeMemory)
				.where(
					and(eq(nodeMemory.projectId, source), sameMemory(target, false)),
				),
			db
				.update(nodeMemory)
				.set({ spaceId: to, projectId: target })
				.where(eq(nodeMemory.projectId, source)),
		);
	}

	if (persons.length > 0) {
		statements.push(
			db
				.update(run)
				.set({
					startedBy: sql`case ${run.startedBy} ${sql.join(
						persons.map(([local, there]) => sql`when ${local} then ${there}`),
						sql` `,
					)} end`,
				})
				.where(
					and(
						ofMovedProjects,
						inArray(
							run.startedBy,
							persons.map(([local]) => local),
						),
					),
				),
		);
	}
	statements.push(
		db
			.update(answerCost)
			.set({
				spaceId: to,
				hostSeq: null,
				sentAt: null,
				...(merged.length === 0
					? {}
					: {
							projectId: sql`case ${answerCost.projectId} ${sql.join(
								merged.map(
									([source, target]) => sql`when ${source} then ${target}`,
								),
								sql` `,
							)} else ${answerCost.projectId} end`,
						}),
				...(persons.length === 0
					? {}
					: {
							personId: sql`case ${answerCost.personId} ${sql.join(
								persons.map(
									([local, there]) => sql`when ${local} then ${there}`,
								),
								sql` `,
							)} else ${answerCost.personId} end`,
						}),
			})
			.where(
				and(
					eq(answerCost.spaceId, from),
					inArray(answerCost.projectId, sources),
					move.runsOf === undefined ? undefined : isNull(answerCost.deviceId),
				),
			),
	);
	statements.push(
		db
			.update(run)
			.set({
				spaceId: to,
				projectId:
					merged.length === 0
						? run.projectId
						: sql`case ${run.projectId} ${sql.join(
								merged.map(
									([source, target]) => sql`when ${source} then ${target}`,
								),
								sql` `,
							)} else ${run.projectId} end`,
			})
			.where(ofMovedProjects),
		db.update(project).set({ spaceId: to }).where(inArray(project.id, keptIds)),
	);
	for (const [source, target] of merged) {
		const remote = rows.get(source)?.remote ?? null;
		statements.push(db.delete(project).where(eq(project.id, source)));
		if (remote !== null) {
			statements.push(
				db
					.update(project)
					.set({ remote })
					.where(and(eq(project.id, target), isNull(project.remote))),
			);
		}
	}

	const [first, ...rest] = statements;
	if (!first) throw new Error("A move has no statements.");
	return [first, ...rest];
}

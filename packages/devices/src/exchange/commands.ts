import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import { runCommand } from "@nightshift/db/schema";
import type { MoveRows, RunCommandInput } from "@nightshift/engine";
import { asDate, instant } from "@nightshift/time";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { RunCommand } from "../contract";

export function commandMoves(db: Database): MoveRows {
	return async ({ from, to, runIds, personMap }) => {
		const persons = Object.entries(personMap).filter(
			([local, there]) => local !== there,
		);
		const statements = [
			db
				.update(runCommand)
				.set({
					spaceId: to,
					...(persons.length > 0
						? {
								personId: sql`case ${runCommand.personId} ${sql.join(
									persons.map(
										([local, there]) => sql`when ${local} then ${there}`,
									),
									sql` `,
								)} else ${runCommand.personId} end`,
							}
						: {}),
				})
				.where(
					and(
						eq(runCommand.spaceId, from),
						inArray(runCommand.runId, [...runIds]),
					),
				),
		];
		return statements;
	};
}

export type RunCommands = ReturnType<typeof createRunCommands>;

export type CommandsChange = { spaceId: string; runId: string };

export type KeptCommandChange = CommandsChange & { walkerId: string };

export function createRunCommands(deps: { db: Database }) {
	const { db } = deps;
	const listeners = new Set<(change: KeptCommandChange) => void>();

	function changed(change: KeptCommandChange) {
		for (const listener of [...listeners]) listener(change);
	}

	function toCommand(row: typeof runCommand.$inferSelect): RunCommand {
		return {
			id: row.id,
			spaceId: row.spaceId,
			runId: row.runId,
			walkerId: row.walkerId,
			personId: row.personId,
			createdAt: instant(row.createdAt),
			kind: row.kind,
			payload: JSON.parse(row.payload),
		} as RunCommand;
	}

	return {
		async enqueue(
			command: RunCommandInput & {
				spaceId: string;
				runId: string;
				walkerId: string;
				personId: string;
			},
		): Promise<RunCommand> {
			const [row] = await db
				.insert(runCommand)
				.values({
					id: randomUUID(),
					spaceId: command.spaceId,
					runId: command.runId,
					walkerId: command.walkerId,
					kind: command.kind,
					payload: JSON.stringify(command.payload),
					personId: command.personId,
				})
				.returning();
			if (!row) throw new Error("Could not keep the command.");
			changed({
				spaceId: row.spaceId,
				runId: row.runId,
				walkerId: row.walkerId,
			});
			return toCommand(row);
		},

		async pendingFor(walkerId: string): Promise<RunCommand[]> {
			const rows = await db
				.select()
				.from(runCommand)
				.where(
					and(eq(runCommand.walkerId, walkerId), isNull(runCommand.doneAt)),
				)
				.orderBy(asc(runCommand.createdAt));
			return rows.map(toCommand);
		},

		async pendingOf(runIds: readonly string[]): Promise<RunCommand[]> {
			if (runIds.length === 0) return [];
			const rows = await db
				.select()
				.from(runCommand)
				.where(
					and(
						inArray(runCommand.runId, [...runIds]),
						isNull(runCommand.doneAt),
					),
				)
				.orderBy(asc(runCommand.createdAt));
			return rows.map(toCommand);
		},

		async pendingIn(
			spaces: readonly string[],
			except: string,
		): Promise<RunCommand[]> {
			if (spaces.length === 0) return [];
			const rows = await db
				.select()
				.from(runCommand)
				.where(
					and(
						inArray(runCommand.spaceId, [...spaces]),
						ne(runCommand.walkerId, except),
						isNull(runCommand.doneAt),
					),
				)
				.orderBy(asc(runCommand.createdAt));
			return rows.map(toCommand);
		},

		async done(
			id: string,
			walkerId: string,
			error: string | null,
		): Promise<void> {
			const rows = await db
				.update(runCommand)
				.set({ doneAt: asDate(), error })
				.where(and(eq(runCommand.id, id), eq(runCommand.walkerId, walkerId)))
				.returning({
					spaceId: runCommand.spaceId,
					runId: runCommand.runId,
					walkerId: runCommand.walkerId,
				});
			for (const row of rows) changed(row);
		},

		onChanged(listener: (change: KeptCommandChange) => void): () => void {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}

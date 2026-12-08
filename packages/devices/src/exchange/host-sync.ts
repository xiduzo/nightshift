import { RUN_NOT_FOUND, withoutPrivatePaths } from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import { ORPCError } from "@orpc/server";
import type { Caller, SyncBatch, SyncCursors } from "../contract";
import type { KeptCommandChange } from "./commands";
import { forbidden, type HostShared } from "./host-deps";
import {
	ForeignRowsError,
	forgetSent,
	isEmpty,
	MissingFlowCopyError,
	MissingProjectError,
	markSent,
	mergeCursors,
	type SentRows,
	sentRows,
} from "./rows";
import type { HostExchange } from "./types";

const STREAM_IDLE_MS = 20_000;

export function hostSync(
	shared: HostShared,
): Pick<
	HostExchange,
	"stream" | "commands" | "pending" | "push" | "command" | "commandDone"
> {
	const { deps, door } = shared;
	const { engine, registry } = deps;
	const { exchange } = engine;

	async function ownerOf(walkerId: string): Promise<string | null> {
		if (walkerId === deps.selfId) return deps.ownerId;
		return (await registry.get(walkerId))?.ownerId ?? null;
	}

	async function batch(
		caller: Caller,
		cursors: SyncCursors,
		spaces: readonly string[],
		sent: SentRows,
	): Promise<SyncBatch> {
		const { rows, cursors: moved } = await exchange.rowsAfter({
			spaces,
			cursors,
			except: caller.deviceId,
			sent,
		});
		const runWalkers = new Map<string, string>();
		for (const runId of new Set(rows.steps.map((s) => s.runId))) {
			if (rows.runs.some((r) => r.id === runId)) continue;
			const owner = await exchange.runOwner(runId);
			if (owner) runWalkers.set(runId, owner.walkerId);
		}
		const owners = new Map<string, string | null>();
		for (const walkerId of new Set([
			...rows.runs.map((r) => r.walkerId),
			...runWalkers.values(),
			...rows.events.map((e) => e.walkerId),
		])) {
			owners.set(walkerId, await ownerOf(walkerId));
		}
		const { spends, ...history } = rows;
		return {
			rows: {
				...withoutPrivatePaths(
					history,
					(walkerId) => owners.get(walkerId) === caller.personId,
					runWalkers,
				),
				spends,
			},
			cursors: moved,
			follows: exchange.feeds.wanted(caller.deviceId),
		};
	}

	function change(
		signal: AbortSignal,
		deviceId: string,
		on:
			| { rows: readonly string[] }
			| { commands: (change: KeptCommandChange) => boolean },
	): Promise<void> {
		return new Promise((resolve) => {
			const done = () => {
				off();
				offSpend();
				clearTimeout(timer);
				signal.removeEventListener("abort", done);
				resolve();
			};
			const off =
				"commands" in on
					? exchange.commands.onChanged((c) => {
							if (on.commands(c)) done();
						})
					: exchange.feeds.onWanted(deviceId, done);
			const timer = setTimeout(done, STREAM_IDLE_MS);
			const offSpend =
				"rows" in on
					? exchange.onSpend(done, { spaces: on.rows, except: deviceId })
					: () => {};
			if ("rows" in on) {
				void exchange
					.landed(signal, STREAM_IDLE_MS, {
						spaces: on.rows,
						except: deviceId,
					})
					.then(done);
			}
			if (signal.aborted) done();
			else signal.addEventListener("abort", done, { once: true });
		});
	}

	const followsOf = (batch: SyncBatch) =>
		batch.follows
			.map((f) => f.stepId)
			.sort()
			.join();

	return {
		async *stream(caller, input, signal) {
			let at = input.cursors;
			let sentFollows = "";
			const sent = sentRows();
			let sentTo = "";
			while (!signal?.aborted) {
				const spaces = await caller.spaces();
				if ([...spaces].sort().join() !== sentTo) {
					forgetSent(sent);
					sentTo = [...spaces].sort().join();
				}
				const cycle = new AbortController();
				const signals = signal ? [signal, cycle.signal] : [cycle.signal];
				const changed = change(AbortSignal.any(signals), caller.deviceId, {
					rows: spaces,
				});
				try {
					const next = await batch(caller, at, spaces, sent);
					const follows = followsOf(next);
					if (!isEmpty(next.rows) || follows !== sentFollows) {
						at = mergeCursors(at, next.cursors);
						sentFollows = follows;
						markSent(sent, next.rows);
						yield next;
						continue;
					}
					await changed;
				} finally {
					cycle.abort();
				}
			}
		},

		async *commands(caller, signal) {
			let sent: string | null = null;
			while (!signal?.aborted) {
				const cycle = new AbortController();
				const signals = signal ? [signal, cycle.signal] : [cycle.signal];
				const changed = change(AbortSignal.any(signals), caller.deviceId, {
					commands: (c) => c.walkerId === caller.deviceId,
				});
				try {
					const commands = await exchange.commands.pendingFor(caller.deviceId);
					const ids = commands.map((c) => c.id).join();
					if (ids !== sent) {
						sent = ids;
						yield { commands };
						continue;
					}
					await changed;
				} finally {
					cycle.abort();
				}
			}
		},

		async *pending(caller, signal) {
			let sent: string | null = null;
			while (!signal?.aborted) {
				const cycle = new AbortController();
				const signals = signal ? [signal, cycle.signal] : [cycle.signal];
				const spaces = await caller.spaces();
				const changed = change(AbortSignal.any(signals), caller.deviceId, {
					commands: (c) =>
						c.walkerId !== caller.deviceId && spaces.includes(c.spaceId),
				});
				try {
					const kept = await exchange.commands.pendingIn(
						spaces,
						caller.deviceId,
					);
					const commands = kept.map(
						({ id, spaceId, runId, kind, createdAt }) => ({
							id,
							spaceId,
							runId,
							kind,
							createdAt,
						}),
					);
					const ids = commands.map((c) => c.id).join();
					if (ids !== sent) {
						sent = ids;
						yield { commands };
						continue;
					}
					await changed;
				} finally {
					cycle.abort();
				}
			}
		},

		async push(caller, { spends, ...rows }) {
			try {
				const kept =
					caller.personId === deps.ownerId ? rows : withoutPrivatePaths(rows);
				const added = await exchange.ingest(
					{ ...kept, spends },
					{
						walker: caller.deviceId,
						spaces: await caller.spaces(),
					},
				);
				return { events: added.length };
			} catch (error) {
				if (error instanceof ForeignRowsError) forbidden(error.message);
				if (
					error instanceof MissingProjectError ||
					error instanceof MissingFlowCopyError
				) {
					throw new ORPCError("CONFLICT", { message: error.message });
				}
				throw error;
			}
		},

		async command(caller, input) {
			await door.open(caller, input);
			const owner = await exchange.runOwner(input.runId);
			if (!owner) throw new Refusal("not-found", RUN_NOT_FOUND);
			if (owner.walkerId === deps.selfId) {
				await door.act(caller, owner.spaceId, input);
				return;
			}
			if (owner.walkerId === caller.deviceId) {
				forbidden("This device runs this run. Act on it there.");
			}
			await exchange.commands.enqueue({
				...input,
				spaceId: owner.spaceId,
				walkerId: owner.walkerId,
				personId: caller.personId,
			});
		},

		async commandDone(caller, input) {
			await exchange.commands.done(input.id, caller.deviceId, input.error);
		},
	};
}

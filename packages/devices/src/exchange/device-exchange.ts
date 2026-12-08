import { createHash } from "node:crypto";
import { documentName, type Engine } from "@nightshift/engine";
import {
	type HostClient,
	hostAnswer,
	type RunCommand,
	type RunRows,
	type SyncCursors,
	syncBatchSchema,
} from "../contract";
import type { HostSpaces, Link } from "../links";
import {
	forgetSent,
	isEmpty,
	MissingProjectError,
	markSent,
	mergeCursors,
	sentRows,
} from "./rows";
import type { RunHistoryExchange } from "./run-history";

const FILES_BEHIND = 16;

export type DeviceExchange = {
	attach(link: Pick<Link, "stream" | "inStep">): () => void;
};

export type AppliedCommands = Map<string, Promise<string | null>>;

export function createDeviceExchange(deps: {
	engine: Pick<Engine, "runs"> & {
		exchange: RunHistoryExchange;
		hostSpaces: Pick<HostSpaces, "ofHost">;
	};
	hostId: string;
	selfId: string;
	applied?: AppliedCommands;
	projectWaitMs?: number;
	idleMs?: number;
	batchRows?: number;
}): DeviceExchange {
	const { engine, hostId, selfId } = deps;
	const { exchange } = engine;
	const applied: AppliedCommands = deps.applied ?? new Map();

	function applyOnce(command: RunCommand): Promise<string | null> {
		const known = applied.get(command.id);
		if (known) return known;
		const result = exchange.apply(command, engine);
		applied.set(command.id, result);
		result.catch(() => {
			if (applied.get(command.id) === result) applied.delete(command.id);
		});
		return result;
	}

	async function take(
		client: HostClient,
		commands: readonly RunCommand[],
		reported: Set<string>,
		signal: AbortSignal,
	): Promise<boolean> {
		const waiting = new Set<string>();
		for (const command of commands) {
			if (reported.has(command.id) || waiting.has(command.runId)) continue;
			let error: string | null;
			try {
				error = await applyOnce(command);
			} catch {
				waiting.add(command.runId);
				continue;
			}
			await client.sync.commandDone({ id: command.id, error }, { signal });
			reported.add(command.id);
		}
		const pending = new Set(commands.map((c) => c.id));
		for (const id of reported) {
			if (!pending.has(id)) reported.delete(id);
		}
		for (const id of applied.keys()) {
			if (!pending.has(id)) applied.delete(id);
		}
		return waiting.size > 0;
	}

	async function push(client: HostClient, signal: AbortSignal) {
		let at = await exchange.cursorsWith(hostId);
		const sent = sentRows();
		let sentTo = "";
		let filed: Promise<void> | null = null;
		let behind = 0;
		let failure: unknown = null;
		while (!signal.aborted) {
			if (failure) throw failure;
			const spaces = await engine.hostSpaces.ofHost(hostId);
			if ([...spaces].sort().join() !== sentTo) {
				forgetSent(sent);
				sentTo = [...spaces].sort().join();
			}
			const cycle = new AbortController();
			const scope = { spaces, only: selfId };
			const landed = new Promise<void>((resolve) => {
				const off = exchange.onSpend(resolve, scope);
				void exchange
					.landed(
						AbortSignal.any([signal, cycle.signal]),
						deps.idleMs ?? 15_000,
						scope,
					)
					.then(resolve);
				cycle.signal.addEventListener("abort", off, { once: true });
			});
			try {
				const { rows: batch, cursors } = await exchange.rowsAfter({
					spaces,
					cursors: at,
					only: selfId,
					limit: deps.batchRows ?? 200,
					sent,
				});
				if (isEmpty(batch)) {
					await (filed ? Promise.race([landed, filed]) : landed);
					continue;
				}
				await client.sync.push(batch, { signal });
				markSent(sent, batch);
				at = mergeCursors(at, cursors);
				const next: Promise<void> = (filed ?? Promise.resolve()).then(() =>
					fileThenAdvance(client, batch, cursors, signal),
				);
				filed = next;
				behind++;
				next.then(
					() => {
						behind--;
						if (filed === next) filed = null;
					},
					(error: unknown) => {
						failure ??= error ?? new Error("A file did not go.");
					},
				);
				if (behind >= FILES_BEHIND) await next;
			} finally {
				cycle.abort();
			}
		}
	}

	async function fileThenAdvance(
		client: HostClient,
		batch: RunRows,
		cursors: SyncCursors,
		signal: AbortSignal,
	) {
		await archive(client, batch, signal);
		await exchange.advance(hostId, cursors);
	}

	const putCheckpoints = new Map<string, string>();

	async function archive(
		client: HostClient,
		batch: RunRows,
		signal: AbortSignal,
	) {
		for (const { ref, content, stamp } of await exchange.walkFilesOf(batch)) {
			const hash =
				ref.kind === "checkpoint"
					? createHash("sha256").update(content).digest("base64")
					: null;
			if (hash !== null && putCheckpoints.get(ref.runId) === hash) continue;
			await client.archive.put(
				{ ref, content, ...(stamp ? { stamp } : {}) },
				{ signal },
			);
			if (hash !== null) putCheckpoints.set(ref.runId, hash);
		}
		for (const event of batch.events) {
			if (event.type === "RunEnded") putCheckpoints.delete(event.runId);
		}
	}

	async function pull(
		link: Pick<Link, "inStep">,
		client: HostClient,
		signal: AbortSignal,
	) {
		const pumps = exchange.feeds.pumps((step, entries, ended, stop) =>
			client.archive.tail(
				{ step, entries, ended },
				{ signal: AbortSignal.any([signal, stop]) },
			),
		);
		try {
			const stream = await client.sync.stream(
				{ cursors: await exchange.cursorsWith(hostId) },
				{ signal },
			);
			for await (const sent of stream) {
				const batch = hostAnswer(syncBatchSchema, sent);
				pumps.set(batch.follows);
				if (!isEmpty(batch.rows)) {
					await ingestWhenReady(batch.rows, link, signal);
					await exchange.advance(hostId, batch.cursors);
				}
			}
		} finally {
			pumps.close();
		}
	}

	async function commands(client: HostClient, signal: AbortSignal) {
		const reported = new Set<string>();
		const stream = await client.sync.commands({}, { signal });
		const batches = stream[Symbol.asyncIterator]();
		let latest: RunCommand[] = [];
		let next: Promise<IteratorResult<{ commands: RunCommand[] }>> | null = null;
		let waits = false;
		try {
			while (!signal.aborted) {
				if (!next) {
					next = batches.next();
					next.catch(() => {});
				}
				const cycle = new AbortController();
				const landed = waits
					? exchange
							.landed(
								AbortSignal.any([signal, cycle.signal]),
								deps.idleMs ?? 15_000,
							)
							.then(() => null)
					: null;
				try {
					const got = await (landed ? Promise.race([next, landed]) : next);
					if (got !== null) {
						if (got.done) return;
						latest = got.value.commands;
						next = null;
					}
				} finally {
					cycle.abort();
				}
				if (signal.aborted) return;
				waits = await take(client, latest, reported, signal);
			}
		} finally {
			void Promise.resolve(batches.return?.()).catch(() => {});
		}
	}

	async function pending(client: HostClient, signal: AbortSignal) {
		const stream = await client.sync.pending({}, { signal });
		for await (const batch of stream) {
			exchange.pendingOnHosts.set(hostId, batch.commands);
		}
	}

	async function ingestWhenReady(
		batch: RunRows,
		link: Pick<Link, "inStep">,
		signal: AbortSignal,
	) {
		try {
			await exchange.ingest(batch);
		} catch (error) {
			if (!(error instanceof MissingProjectError)) throw error;
			const spaces = [...new Set(batch.runs.map((run) => run.spaceId))];
			const inStep = await link.inStep(
				spaces.map((id) => documentName("space", id)),
				{
					timeoutMs: deps.projectWaitMs ?? 30_000,
					signal,
				},
			);
			if (!inStep) throw error;
			await exchange.ingest(batch);
		}
	}

	return {
		attach(link) {
			const stops = [
				link.stream("sync.push", push),
				link.stream("sync.stream", (client, signal) =>
					pull(link, client, signal),
				),
				link.stream("sync.commands", commands),
				link.stream("sync.pending", pending),
			];
			return () => {
				for (const stop of stops) stop();
			};
		},
	};
}

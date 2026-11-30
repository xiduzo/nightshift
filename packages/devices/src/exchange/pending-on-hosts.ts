import type { PendingElsewhere } from "../contract";
import type { CommandsChange } from "./commands";

export type PendingOnHosts = {
	set(hostId: string, commands: readonly PendingElsewhere[]): void;
	add(hostId: string, command: PendingElsewhere): void;
	of(runIds: readonly string[]): Map<string, PendingElsewhere[]>;
	onChanged(listener: (change: CommandsChange) => void): () => void;
};

const SENT_MS = 30_000;

export function createPendingOnHosts(
	options: {
		sentMs?: number;
		after?: (ms: number, run: () => void) => () => void;
	} = {},
): PendingOnHosts {
	const byHost = new Map<string, readonly PendingElsewhere[]>();
	const listeners = new Set<(change: CommandsChange) => void>();
	const sent = new Map<string, () => void>();
	const schedule =
		options.after ??
		((ms: number, run: () => void) => {
			const timer = setTimeout(run, ms);
			timer.unref?.();
			return () => clearTimeout(timer);
		});

	function idsByRun(commands: readonly PendingElsewhere[]) {
		const runs = new Map<string, { spaceId: string; ids: string[] }>();
		for (const c of commands) {
			const run = runs.get(c.runId) ?? {
				spaceId: c.spaceId,
				ids: [] as string[],
			};
			run.ids.push(c.id);
			runs.set(c.runId, run);
		}
		return new Map(
			[...runs].map(([runId, { spaceId, ids }]) => [
				runId,
				{ spaceId, ids: ids.sort().join() },
			]),
		);
	}

	function replace(hostId: string, next: readonly PendingElsewhere[]) {
		const before = idsByRun(byHost.get(hostId) ?? []);
		const kept = new Set(next.map((c) => c.id));
		for (const c of byHost.get(hostId) ?? []) {
			if (kept.has(c.id)) continue;
			sent.get(c.id)?.();
			sent.delete(c.id);
		}
		byHost.set(hostId, next);
		const after = idsByRun(next);
		const changes: CommandsChange[] = [];
		for (const [runId, run] of before) {
			if (after.get(runId)?.ids !== run.ids) {
				changes.push({ spaceId: run.spaceId, runId });
			}
		}
		for (const [runId, run] of after) {
			if (!before.has(runId)) changes.push({ spaceId: run.spaceId, runId });
		}
		for (const change of changes) {
			for (const listener of [...listeners]) listener(change);
		}
	}

	return {
		set(hostId, commands) {
			replace(hostId, [...commands]);
		},

		add(hostId, command) {
			const known = byHost.get(hostId);
			if (!known) return;
			if (
				known.some((c) => c.runId === command.runId && c.kind === command.kind)
			) {
				return;
			}
			replace(hostId, [...known, command]);
			sent.set(
				command.id,
				schedule(options.sentMs ?? SENT_MS, () => {
					sent.delete(command.id);
					const now = byHost.get(hostId);
					if (now?.some((c) => c.id === command.id)) {
						replace(
							hostId,
							now.filter((c) => c.id !== command.id),
						);
					}
				}),
			);
		},

		of(runIds) {
			const wanted = new Set(runIds);
			const runs = new Map<string, PendingElsewhere[]>();
			for (const commands of byHost.values()) {
				for (const c of commands) {
					if (!wanted.has(c.runId)) continue;
					const pending = runs.get(c.runId) ?? [];
					pending.push(c);
					runs.set(c.runId, pending);
				}
			}
			for (const pending of runs.values()) {
				pending.sort((x, y) => x.createdAt - y.createdAt);
			}
			return runs;
		},

		onChanged(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}

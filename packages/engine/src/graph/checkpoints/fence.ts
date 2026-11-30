import { AsyncLocalStorage } from "node:async_hooks";
import type { RunnableConfig } from "@langchain/core/runnables";
import type {
	ChannelVersions,
	Checkpoint,
	CheckpointMetadata,
	PendingWrite,
} from "@langchain/langgraph-checkpoint";
import type { Database } from "@nightshift/db";

import type { RunLog } from "../../log";
import { LibsqlSaver } from "./checkpointer";

export class FencedError extends Error {
	constructor(runId: string) {
		super(`The run ${runId} was stopped: this drive writes nothing more.`);
		this.name = "FencedError";
	}
}

export type Fence = {
	readonly closed: boolean;
	write<T>(fn: () => Promise<T>): Promise<T>;
	close(): Promise<void>;
};

export function createFence(runId: string): Fence {
	let closed = false;
	const inFlight = new Set<Promise<unknown>>();
	const writing = new AsyncLocalStorage<true>();
	return {
		get closed() {
			return closed;
		},
		write<T>(fn: () => Promise<T>): Promise<T> {
			if (writing.getStore()) return fn();
			if (closed) return Promise.reject(new FencedError(runId));
			const promise = writing.run(true, fn);
			inFlight.add(promise);
			const done = () => inFlight.delete(promise);
			promise.then(done, done);
			return promise;
		},
		async close(): Promise<void> {
			closed = true;
			await Promise.allSettled([...inFlight]);
		},
	};
}

export function fencedLog(log: RunLog, fence: Fence): RunLog {
	return {
		...log,
		append: (input, writes) => fence.write(() => log.append(input, writes)),
	};
}

export class FencedSaver extends LibsqlSaver {
	constructor(
		db: Database,
		private readonly fence: Fence,
	) {
		super(db.$client);
	}

	override put(
		config: RunnableConfig,
		checkpoint: Checkpoint,
		metadata: CheckpointMetadata,
		newVersions?: ChannelVersions,
	): Promise<RunnableConfig> {
		return this.fence.write(() =>
			super.put(config, checkpoint, metadata, newVersions),
		);
	}

	override putWrites(
		config: RunnableConfig,
		writes: PendingWrite[],
		taskId: string,
		taskPath?: string,
	): Promise<void> {
		return this.fence.write(() =>
			super.putWrites(config, writes, taskId, taskPath),
		);
	}

	override pruneThread(threadId: string): Promise<void> {
		return this.fence.write(() => super.pruneThread(threadId));
	}

	override deleteThread(threadId: string): Promise<void> {
		return this.fence.write(() => super.deleteThread(threadId));
	}
}

import type {
	DecisionInput,
	DecisionResult,
	ValueInput,
	ValueResult,
} from "@nightshift/agents/types";
import type {
	Capabilities,
	Device,
	ExecEvent,
	ExecInput,
	OfferedSessionInput,
	ReadFileResult,
	RestoredWorktree,
	RunFolder,
	SessionEvent,
	SessionInput,
	ToolResult,
	WebRequestResult,
	Worktree,
	WorktreeChanges,
} from "@nightshift/engine";
import { Refusal, wordsFor } from "@nightshift/refusal";
import {
	refusalOfCode,
	type WorkCall,
	type WorkFor,
	type WorkRelay,
	type WorkReply,
} from "../contract";
import { pause } from "../links";

function stopped(name: string): string {
	return `${name} stopped answering before the step ended.`;
}

function refusalOf(
	reply: Pick<
		Extract<WorkReply, { kind: "error" }>,
		"message" | "code" | "offline"
	>,
): Refusal {
	return refusalOfCode({
		...reply,
		kind: reply.offline ? "unavailable" : "conflict",
	});
}

function failureWords(error: unknown, call: string): string {
	if (!(error instanceof Refusal))
		console.error(`[work] ${call} failed:`, error);
	return wordsFor(error);
}

function noAnswer(name: string): string {
	return `${name} did not answer in time. Check that it is online, then try again.`;
}

export const CALL_DEADLINES_MS: Partial<Record<WorkCall["kind"], number>> = {
	capabilities: 60_000,
	itemBranch: 2 * 60_000,
	snapshotWorktree: 2 * 60_000,
	worktreeChanges: 2 * 60_000,
	runFolder: 60_000,
	readFile: 30_000,
	worktree: 3 * 60_000,
	restoreWorktree: 3 * 60_000,
	handOff: 3 * 60_000,
	receiveHandOff: 3 * 60_000,
};

export const CLEANUP_WAIT_MS = 30_000;

export function remoteDevice(
	relay: WorkRelay,
	device: { id: string; name: string },
	forRun: WorkFor,
	options: {
		pause?: (ms: number, signal: AbortSignal) => Promise<void>;
	} = {},
): Device {
	const wait = options.pause ?? pause;
	const ask = (call: WorkCall, signal?: AbortSignal) =>
		relay.call(device.id, { ...forRun, call }, signal);

	function streamed(call: WorkCall, signal: AbortSignal) {
		const giveUp = new AbortController();
		const over = new AbortController();
		const request = { ...forRun, call };
		const replies = (
			relay.stops
				? relay.call(device.id, request, giveUp.signal, signal)
				: relay.call(
						device.id,
						request,
						AbortSignal.any([signal, giveUp.signal]),
					)
		)[Symbol.asyncIterator]();
		const afterStop = () => {
			void wait(CLEANUP_WAIT_MS, over.signal).then(() => {
				if (!over.signal.aborted) giveUp.abort();
			});
		};
		if (relay.stops) {
			if (signal.aborted) afterStop();
			else signal.addEventListener("abort", afterStop, { once: true });
		}
		let last = false;
		const end = () => {
			signal.removeEventListener("abort", afterStop);
			over.abort();
		};
		return {
			next: () => replies.next(),
			lastCame() {
				last = true;
			},
			async close() {
				if (!last) {
					try {
						await replies.return?.();
					} finally {
						end();
					}
					return;
				}
				const late = wait(CLEANUP_WAIT_MS, over.signal).then(
					() => "late" as const,
				);
				try {
					while (true) {
						const next = await Promise.race([replies.next(), late]);
						if (next === "late") {
							giveUp.abort();
							return;
						}
						if (next.done) return;
					}
				} catch {
				} finally {
					end();
				}
			},
		};
	}

	async function once<T>(call: WorkCall, signal?: AbortSignal): Promise<T> {
		const limit = CALL_DEADLINES_MS[call.kind];
		const deadline =
			limit === undefined ? undefined : AbortSignal.timeout(limit);
		const ended =
			signal && deadline
				? AbortSignal.any([signal, deadline])
				: (signal ?? deadline);
		for await (const reply of ask(call, ended)) {
			if (reply.kind === "result") return reply.value as T;
			if (reply.kind === "error") throw refusalOf(reply);
		}
		if (deadline?.aborted && !signal?.aborted) {
			throw new Refusal("unavailable", noAnswer(device.name));
		}
		throw new Refusal("unavailable", stopped(device.name));
	}

	async function* session(
		input: SessionInput | OfferedSessionInput,
	): AsyncGenerator<SessionEvent> {
		const { signal, ...rest } = input;
		let started = false;
		let ended = false;
		const replies = streamed({ kind: "session", input: rest }, signal);
		try {
			while (true) {
				const next = await replies.next();
				if (next.done) break;
				const reply = next.value;
				if (reply.kind === "error") {
					replies.lastCame();
					yield started
						? {
								type: "error",
								kind: signal.aborted
									? "aborted"
									: reply.offline
										? "network"
										: "harness",
								message: reply.message,
							}
						: { type: "refused", message: reply.message };
					return;
				}
				if (reply.kind !== "item") continue;
				const event = reply.item as SessionEvent;
				if (event.type === "ready" || event.type === "refused") started = true;
				if (event.type === "finished" || event.type === "error") {
					ended = true;
					replies.lastCame();
				}
				yield event;
			}
		} finally {
			await replies.close();
		}
		if (ended) return;
		const message = signal.aborted
			? "The session was stopped."
			: stopped(device.name);
		if (!started) {
			yield { type: "refused", message };
			return;
		}
		yield {
			type: "error",
			kind: signal.aborted ? "aborted" : "network",
			message,
		};
	}

	async function* exec(input: ExecInput): AsyncGenerator<ExecEvent> {
		const { signal, ...rest } = input;
		const replies = streamed({ kind: "exec", input: rest }, signal);
		try {
			while (true) {
				const next = await replies.next();
				if (next.done) break;
				const reply = next.value;
				if (reply.kind === "error") {
					replies.lastCame();
					yield { type: "exit", exitCode: null, spawnError: reply.message };
					return;
				}
				if (reply.kind !== "item") continue;
				const event = reply.item as ExecEvent;
				if (event.type === "exit") replies.lastCame();
				yield event;
				if (event.type === "exit") return;
			}
		} finally {
			await replies.close();
		}
		yield {
			type: "exit",
			exitCode: null,
			spawnError: signal.aborted ? null : stopped(device.name),
		};
	}

	function decide(input: DecisionInput): Promise<DecisionResult>;
	function decide(input: ValueInput): Promise<ValueResult>;
	async function decide(
		input: DecisionInput | ValueInput,
	): Promise<DecisionResult | ValueResult> {
		const { signal, ...rest } = input;
		try {
			return await once({ kind: "decide", input: rest }, signal);
		} catch (error) {
			return {
				kind: "error",
				errorKind: signal.aborted ? "aborted" : "harness",
				message: failureWords(error, `a decide call on ${device.name}`),
				costUsd: null,
			};
		}
	}

	return {
		id: device.id,
		name: device.name,
		state: async () => ({
			online: await relay.online(device.id, forRun.spaceId),
		}),
		async capabilities(query = {}) {
			const has = await once<Capabilities>({ kind: "capabilities", query });
			return { ...has, elsewhere: device.name };
		},
		session,
		exec,
		async callTool(input): Promise<ToolResult> {
			const { signal, ...rest } = input;
			try {
				return await once<ToolResult>(
					{ kind: "callTool", input: rest },
					signal,
				);
			} catch (error) {
				return {
					kind: "failed",
					message: failureWords(error, `a tool call on ${device.name}`),
					arguments: null,
				};
			}
		},
		async request(input): Promise<WebRequestResult> {
			const { signal, ...rest } = input;
			try {
				return await once<WebRequestResult>(
					{ kind: "request", input: rest },
					signal,
				);
			} catch (error) {
				return {
					kind: "failed",
					message: failureWords(error, `a web request on ${device.name}`),
					network: true,
				};
			}
		},
		readFile({ signal, ...input }) {
			return once<ReadFileResult>({ kind: "readFile", input }, signal);
		},
		decide,
		worktree: (run) => once<Worktree>({ kind: "worktree", run }),
		async restoreWorktree(input) {
			try {
				return await once<RestoredWorktree | null>({
					kind: "restoreWorktree",
					...input,
				});
			} catch (error) {
				if (error instanceof Refusal && error.kind === "conflict") throw error;
				console.warn(
					`[devices] ${device.name} did not take the call to make a run's copy again:`,
					error instanceof Error ? error.message : error,
				);
				return null;
			}
		},
		runFolder: (run) => once<RunFolder>({ kind: "runFolder", run }),
		handOff: (input) =>
			once<{ commit: string; branch: string }>({ kind: "handOff", ...input }),
		receiveHandOff: (input) =>
			once<Worktree>({ kind: "receiveHandOff", ...input }),
		itemBranch: (input) =>
			once<{ branch: string; base: string }>({ kind: "itemBranch", ...input }),
		snapshotWorktree: ({ cwd, signal }) =>
			once<{ tree: string }>({ kind: "snapshotWorktree", cwd }, signal),
		worktreeChanges: ({ cwd, from, signal }) =>
			once<WorktreeChanges>({ kind: "worktreeChanges", cwd, from }, signal),
	};
}

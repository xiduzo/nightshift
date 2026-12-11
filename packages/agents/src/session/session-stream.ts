import type { AgentEvent } from "../port";
import { END_GRACE_MS } from "./agent-processes";
import type { Translator } from "./translate";

const ABORTED = Symbol("aborted");
const QUEUED = Symbol("queued");

type Wake = typeof ABORTED | typeof QUEUED;

function wakeup(signal: AbortSignal): {
	wait: () => Promise<Wake>;
	wake: (reason: Wake) => void;
	dispose: () => void;
} {
	let resolve: ((reason: Wake) => void) | undefined;
	const wake = (reason: Wake) => resolve?.(reason);
	const onAbort = () => wake(ABORTED);
	signal.addEventListener("abort", onAbort, { once: true });
	return {
		wait: () =>
			new Promise<Wake>((settle) => {
				resolve = settle;
			}),
		wake,
		dispose: () => signal.removeEventListener("abort", onAbort),
	};
}

async function closeWithin(
	iterator: AsyncIterator<unknown>,
	ms: number,
): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const closed = Promise.resolve()
		.then(() => iterator.return?.())
		.catch(() => {});
	const timeout = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, ms);
	});
	await Promise.race([closed, timeout]);
	clearTimeout(timer);
}

export async function* streamSession(options: {
	chunks: AsyncIterable<unknown>;
	translator: Translator;
	signal: AbortSignal;
	abortGraceMs?: number;
}): AsyncGenerator<AgentEvent> {
	const { translator, signal } = options;
	const graceMs = options.abortGraceMs ?? END_GRACE_MS;
	const wakes = wakeup(signal);
	let iterator: AsyncIterator<unknown> | undefined;
	let thrown: unknown;
	let sourceDone = false;

	try {
		try {
			iterator = options.chunks[Symbol.asyncIterator]();
			let next: Promise<IteratorResult<unknown>> | undefined;
			let listening = false;
			let queued = false;
			while (!signal.aborted) {
				if (!next) {
					next = iterator.next();
					next.catch(() => {});
				}
				if (!listening) {
					listening = true;
					void translator.whenQueued().then(() => {
						queued = true;
						wakes.wake(QUEUED);
					});
				}
				if (queued) {
					queued = false;
					listening = false;
					for (const event of translator.drain()) yield event;
					continue;
				}
				const result = await Promise.race([next, wakes.wait()]);
				if (result === ABORTED) break;
				if (result === QUEUED) continue;
				next = undefined;
				if (result.done) {
					sourceDone = true;
					break;
				}
				for (const event of translator.push(result.value)) yield event;
				if (translator.settled()) {
					sourceDone = true;
					void closeWithin(iterator, graceMs);
					break;
				}
			}
		} catch (error) {
			thrown = error;
			sourceDone = true;
		}

		if (iterator && !sourceDone) {
			sourceDone = true;
			await closeWithin(iterator, graceMs);
		}
		for (const event of translator.finish({
			aborted: signal.aborted,
			thrown,
		})) {
			yield event;
		}
	} finally {
		wakes.dispose();
		if (iterator && !sourceDone) void closeWithin(iterator, graceMs);
	}
}

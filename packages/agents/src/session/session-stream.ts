import type { AgentEvent } from "../port";
import type { Translator } from "./translate";

const ABORTED = Symbol("aborted");
const QUEUED = Symbol("queued");

function abortPromise(signal: AbortSignal): {
	promise: Promise<typeof ABORTED>;
	dispose: () => void;
} {
	let onAbort = () => {};
	const promise = new Promise<typeof ABORTED>((resolve) => {
		onAbort = () => resolve(ABORTED);
		if (signal.aborted) resolve(ABORTED);
		else signal.addEventListener("abort", onAbort, { once: true });
	});
	return {
		promise,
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
	const graceMs = options.abortGraceMs ?? 5_000;
	const abort = abortPromise(signal);
	let iterator: AsyncIterator<unknown> | undefined;
	let thrown: unknown;
	let sourceDone = false;

	try {
		try {
			iterator = options.chunks[Symbol.asyncIterator]();
			let next: Promise<IteratorResult<unknown>> | undefined;
			let queued: Promise<typeof QUEUED> | undefined;
			while (!signal.aborted) {
				if (!next) {
					next = iterator.next();
					next.catch(() => {});
				}
				queued ??= translator.whenQueued().then(() => QUEUED);
				const result = await Promise.race([next, abort.promise, queued]);
				if (result === ABORTED) break;
				if (result === QUEUED) {
					queued = undefined;
					for (const event of translator.drain()) yield event;
					continue;
				}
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
		abort.dispose();
		if (iterator && !sourceDone) void closeWithin(iterator, graceMs);
	}
}

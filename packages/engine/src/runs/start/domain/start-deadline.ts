import { Refusal } from "@nightshift/refusal";

export const START_DEADLINE_MS = 4 * 60_000;

export const START_TOO_LONG =
	"The run did not start in time. Check that its device is online, then start the run again.";

export async function beforeDeadline<T>(
	ms: number,
	work: (deadline: AbortSignal) => Promise<T>,
): Promise<T> {
	const deadline = AbortSignal.timeout(ms);
	let onAbort = () => {};
	const late = new Promise<never>((_, reject) => {
		onAbort = () => reject(new Refusal("unavailable", START_TOO_LONG));
		deadline.addEventListener("abort", onAbort, { once: true });
	});
	try {
		return await Promise.race([work(deadline), late]);
	} finally {
		deadline.removeEventListener("abort", onAbort);
	}
}

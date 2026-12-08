export const PUSH_DEADLINE_MS = 10_000;

export function withinDeadline<T>(
	work: Promise<T>,
	ms: number,
	what: string,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`${what} did not answer in ${ms} ms.`)),
			ms,
		);
	});
	return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

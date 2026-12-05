export async function consumeStream<T>(
	stream: AsyncIterable<T>,
	options: {
		signal: AbortSignal;
		graceMs: number;
		onItem: (item: T) => Promise<void> | void;
		isLast: (item: T) => boolean;
	},
): Promise<"ended" | "abandoned"> {
	const iterator = stream[Symbol.asyncIterator]();
	let timer: ReturnType<typeof setTimeout> | undefined;
	let gone = false;
	let wake: ((value: "abandoned") => void) | undefined;
	const onAbort = () => {
		timer = setTimeout(() => {
			gone = true;
			wake?.("abandoned");
		}, options.graceMs);
	};
	if (options.signal.aborted) onAbort();
	else options.signal.addEventListener("abort", onAbort, { once: true });
	const abandoned = () =>
		gone
			? Promise.resolve("abandoned" as const)
			: new Promise<"abandoned">((resolve) => {
					wake = resolve;
				});
	let open = true;

	try {
		while (true) {
			const result = await Promise.race([iterator.next(), abandoned()]);
			if (result === "abandoned") {
				open = false;
				void close(iterator);
				return "abandoned";
			}
			if (result.done) {
				open = false;
				return "ended";
			}
			await options.onItem(result.value);
			if (options.isLast(result.value)) return "ended";
		}
	} finally {
		if (open) await Promise.race([close(iterator), abandoned()]);
		clearTimeout(timer);
		options.signal.removeEventListener("abort", onAbort);
	}
}

export async function closeStream(
	iterator: AsyncIterator<unknown>,
	graceMs: number,
): Promise<"ended" | "abandoned"> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const abandoned = new Promise<"abandoned">((resolve) => {
		timer = setTimeout(() => resolve("abandoned"), graceMs);
	});
	try {
		return await Promise.race([
			close(iterator).then(() => "ended" as const),
			abandoned,
		]);
	} finally {
		clearTimeout(timer);
	}
}

function close(iterator: AsyncIterator<unknown>): Promise<void> {
	return Promise.resolve()
		.then(() => iterator.return?.())
		.then(
			() => {},
			() => {},
		);
}

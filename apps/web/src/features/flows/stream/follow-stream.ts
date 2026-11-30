export type StreamEnd =
	| { kind: "done" }
	| { kind: "error"; message: string }
	| { kind: "stopped" }
	| { kind: "broken"; message?: string };

export async function followStream<
	E extends { type: string; message?: unknown },
>(
	open: () => Promise<AsyncIterable<E>>,
	signal: AbortSignal,
	onEvent: (event: E) => void,
): Promise<StreamEnd> {
	try {
		const events = await open();
		for await (const event of events) {
			if (signal.aborted) return { kind: "stopped" };
			onEvent(event);
			if (event.type === "done") return { kind: "done" };
			if (event.type === "error")
				return { kind: "error", message: String(event.message ?? "") };
		}
	} catch (error) {
		if (signal.aborted) return { kind: "stopped" };
		return {
			kind: "broken",
			message:
				error instanceof Error && error.message ? error.message : undefined,
		};
	}
	return signal.aborted ? { kind: "stopped" } : { kind: "broken" };
}

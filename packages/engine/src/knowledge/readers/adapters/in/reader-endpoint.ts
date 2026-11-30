import {
	createLoopback,
	type LoopbackState,
	newLoopbackState,
} from "@nightshift/agents/loopback";
import { messageOf } from "@nightshift/refusal";

export type ReaderRoute = {
	handle(
		action: string,
		params: URLSearchParams,
		signal: AbortSignal,
	): Promise<Response>;
};

const holder = globalThis as {
	nightshiftPageReaders?: LoopbackState<ReaderRoute>;
};

const plain = (text: string, status: number) =>
	new Response(text, {
		status,
		headers: { "content-type": "text/plain; charset=utf-8" },
	});

const REFUSALS = {
	unknown: () => plain("Not found.", 404),
	ended: () => plain("This step has ended. Its page reader is gone.", 410),
	unauthorized: () => plain("Unauthorized.", 401),
};

export const openReaderRoute = createLoopback<ReaderRoute>({
	name: "page-reader",
	prefix: "/reader/",
	state() {
		holder.nightshiftPageReaders ??= newLoopbackState();
		return holder.nightshiftPageReaders;
	},
	refuse: (why) => REFUSALS[why](),
	async handle(route, request, [action = "", ...rest]) {
		if (request.method !== "GET" || rest.length > 0) {
			return plain("Not found.", 404);
		}
		try {
			const { searchParams } = new URL(request.url);
			return await route.handle(action, searchParams, request.signal);
		} catch (error) {
			return plain(`The page reader stopped: ${messageOf(error)}`, 500);
		}
	},
});

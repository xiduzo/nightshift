import { describe, expect, test } from "bun:test";
import { createGunzip } from "node:zlib";

import { acceptsGzip, gzipEventStream } from "./stream-encoding";

const request = (acceptEncoding?: string) =>
	new Request("http://localhost:3000/rpc/runs/watch", {
		method: "POST",
		headers: acceptEncoding ? { "accept-encoding": acceptEncoding } : {},
	});

const frame = (n: number) =>
	`event: message\ndata: {"json":{"n":${n},"text":"${"word ".repeat(40)}"}}\n\n`;

function eventStream(onCancel?: (reason: unknown) => void) {
	let push: (text: string) => void = () => {};
	let close: () => void = () => {};
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			push = (text) => controller.enqueue(encoder.encode(text));
			close = () => controller.close();
		},
		cancel: onCancel,
	});
	const response = new Response(body, {
		headers: { "content-type": "text/event-stream" },
	});
	return { response, push: (text: string) => push(text), close: () => close() };
}

function gunzipped(body: ReadableStream<Uint8Array>) {
	const gunzip = createGunzip();
	let text = "";
	const waiters: (() => void)[] = [];
	gunzip.on("data", (chunk: Buffer) => {
		text += chunk.toString("utf8");
		for (const wake of waiters.splice(0)) wake();
	});
	void (async () => {
		for await (const chunk of body) gunzip.write(chunk);
		gunzip.end();
	})();
	return {
		text: () => text,
		async until(part: string) {
			while (!text.includes(part)) {
				await new Promise<void>((resolve) => waiters.push(resolve));
			}
		},
	};
}

describe("a streamed reply on the wire", () => {
	test("a reader that takes gzip gets each pushed frame while the stream stays open", async () => {
		const stream = eventStream();
		const reply = gzipEventStream(
			request("gzip, deflate, br"),
			stream.response,
		);
		expect(reply.headers.get("content-encoding")).toBe("gzip");
		expect(reply.headers.get("content-type")).toBe("text/event-stream");
		const read = gunzipped(reply.body as ReadableStream<Uint8Array>);

		stream.push(frame(1));
		await read.until(frame(1));
		stream.push(frame(2));
		stream.push(frame(3));
		await read.until(frame(3));
		expect(read.text()).toBe(frame(1) + frame(2) + frame(3));
		stream.close();
	});

	test("a long replay comes out whole and smaller", async () => {
		const stream = eventStream();
		const reply = gzipEventStream(request("gzip"), stream.response);
		const frames = Array.from({ length: 2000 }, (_, n) => frame(n));
		for (const one of frames) stream.push(one);
		stream.close();
		const wire = new Uint8Array(await reply.arrayBuffer());
		const read = gunzipped(
			new Response(wire).body as ReadableStream<Uint8Array>,
		);
		await read.until(frames.at(-1) as string);
		expect(read.text()).toBe(frames.join(""));
		expect(wire.byteLength * 6).toBeLessThan(frames.join("").length);
	});

	test("a reader that does not take gzip gets the stream as it was", () => {
		const stream = eventStream();
		expect(gzipEventStream(request(), stream.response)).toBe(stream.response);
		expect(gzipEventStream(request("gzip;q=0, br"), stream.response)).toBe(
			stream.response,
		);
	});

	test("a reply that is not a stream stays as it was", () => {
		const json = Response.json({ ok: true });
		expect(gzipEventStream(request("gzip"), json)).toBe(json);
	});

	test("a reader that goes away stops the stream behind it", async () => {
		let cancelled = false;
		const stream = eventStream(() => {
			cancelled = true;
		});
		const reply = gzipEventStream(request("gzip"), stream.response);
		stream.push(frame(1));
		await (reply.body as ReadableStream<Uint8Array>).cancel("gone");
		expect(cancelled).toBe(true);
	});
});

describe("which encodings a reader takes", () => {
	test("gzip counts unless its quality is zero", () => {
		expect(acceptsGzip("gzip, deflate")).toBe(true);
		expect(acceptsGzip("br;q=1.0, gzip;q=0.8")).toBe(true);
		expect(acceptsGzip("*")).toBe(true);
		expect(acceptsGzip("gzip;q=0")).toBe(false);
		expect(acceptsGzip("br, zstd")).toBe(false);
		expect(acceptsGzip(null)).toBe(false);
	});
});

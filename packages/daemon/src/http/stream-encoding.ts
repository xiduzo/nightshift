import { constants, createGzip } from "node:zlib";

export function acceptsGzip(acceptEncoding: string | null): boolean {
	if (!acceptEncoding) return false;
	return acceptEncoding.split(",").some((part) => {
		const [name, ...params] = part.trim().toLowerCase().split(";");
		if (name !== "gzip" && name !== "*") return false;
		const quality = params
			.map((param) => param.trim())
			.find((param) => param.startsWith("q="));
		return quality === undefined || Number(quality.slice(2)) > 0;
	});
}

export function gzipEventStream(
	request: Request,
	response: Response,
): Response {
	const body = response.body;
	if (!body) return response;
	if (!response.headers.get("content-type")?.startsWith("text/event-stream")) {
		return response;
	}
	if (response.headers.has("content-encoding")) return response;
	if (!acceptsGzip(request.headers.get("accept-encoding"))) return response;
	const headers = new Headers(response.headers);
	headers.set("content-encoding", "gzip");
	headers.delete("content-length");
	headers.append("vary", "Accept-Encoding");
	headers.set("cache-control", "no-cache, no-transform");
	return new Response(burstGzip(body), {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

const MAX_BURST_BYTES = 64 * 1024;

function burstGzip(source: ReadableStream<Uint8Array>): ReadableStream {
	const reader = source.getReader();
	const gzip = createGzip();
	let burst: Uint8Array[] = [];
	let burstBytes = 0;
	let ended = false;
	let wantMore: (() => void) | null = null;
	const writeBurst = () => {
		const chunks = burst;
		burst = [];
		burstBytes = 0;
		if (ended || chunks.length === 0) return;
		gzip.write(chunks.length === 1 ? chunks[0] : Buffer.concat(chunks));
		gzip.flush(constants.Z_SYNC_FLUSH);
	};
	return new ReadableStream<Uint8Array>({
		start(controller) {
			gzip.on("data", (chunk: Buffer) => {
				controller.enqueue(
					new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
				);
			});
			gzip.once("end", () => controller.close());
			gzip.once("error", (error) => controller.error(error));
			const pump = async () => {
				try {
					for (;;) {
						while ((controller.desiredSize ?? 1) <= 0) {
							await new Promise<void>((resolve) => {
								wantMore = resolve;
							});
						}
						const { done, value } = await reader.read();
						if (ended) return;
						if (done) {
							writeBurst();
							ended = true;
							gzip.end();
							return;
						}
						burst.push(value);
						burstBytes += value.byteLength;
						if (burstBytes >= MAX_BURST_BYTES) {
							writeBurst();
							await new Promise((resolve) => setImmediate(resolve));
						} else if (burst.length === 1) setImmediate(writeBurst);
					}
				} catch (error) {
					if (ended) return;
					ended = true;
					gzip.destroy();
					controller.error(error);
				}
			};
			void pump();
		},
		pull() {
			const resolve = wantMore;
			wantMore = null;
			resolve?.();
		},
		async cancel(reason) {
			ended = true;
			gzip.destroy();
			wantMore?.();
			await reader.cancel(reason);
		},
	});
}

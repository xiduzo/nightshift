import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { PROTOCOL_VERSION } from "@nightshift/refusal";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { HOST_HEADER, type HostClient, VERSION_HEADER } from "../contract";
import { pinnedFetch } from "../reach";

const GZIP_FROM_BYTES = 8 * 1024;

const gzipAsync = promisify(gzip);

export function hostClient(
	address: string,
	options: {
		key?: string;
		hostId?: string;
		certificate?: string | null;
	} = {},
): HostClient {
	const send = pinnedFetch(options.certificate ?? null);
	const link = new RPCLink({
		url: `${address.replace(/\/$/, "")}/rpc`,
		headers: {
			[VERSION_HEADER]: String(PROTOCOL_VERSION),
			...(options.hostId ? { [HOST_HEADER]: options.hostId } : {}),
			...(options.key ? { authorization: `Bearer ${options.key}` } : {}),
		},
		fetch: async (request, init) => send(await compressed(request), init),
	});
	return createORPCClient(link);
}

async function compressed(request: Request): Promise<Request> {
	if (request.method === "GET" || request.method === "HEAD" || !request.body) {
		return request;
	}
	const body = new Uint8Array(await request.arrayBuffer());
	const headers = new Headers(request.headers);
	const large = body.byteLength >= GZIP_FROM_BYTES;
	if (large) {
		headers.set("content-encoding", "gzip");
		headers.delete("content-length");
	}
	return new Request(request.url, {
		method: request.method,
		headers,
		body: large ? new Uint8Array(await gzipAsync(body)) : body,
		signal: request.signal,
	});
}

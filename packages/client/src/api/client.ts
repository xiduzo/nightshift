import type { ClientContext, ClientLink } from "@orpc/client";
import { createORPCClient } from "@orpc/client";
import { RPCLink, type RPCLinkOptions } from "@orpc/client/fetch";
import { BatchLinkPlugin } from "@orpc/client/plugins";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

import type { ApiClient, ApiQueryUtils } from "./types";

export const RPC_PATH = "/rpc";

export const STREAMING_PROCEDURES: readonly string[] = [
	"assistant.suggest",
	"assistant.chat",
	"assistant.explain",
	"runs.watch",
	"notifications.watch",
	"devices.join",
	"devices.work",
	"devices.call",
	"sync.stream",
	"sync.commands",
	"sync.pending",
	"archive.follow",
];

const MAX_BATCH = 10;

export type ApiTransport = {
	baseUrl: string;
	fetch?: RPCLinkOptions<ClientContext>["fetch"];
	headers?: RPCLinkOptions<ClientContext>["headers"];
};

export type ApiClientOptions =
	| ApiTransport
	| { link: ClientLink<ClientContext> };

export function createApiClient(options: ApiClientOptions): ApiClient {
	return createORPCClient(
		"link" in options ? options.link : transportLink(options),
	);
}

function transportLink(transport: ApiTransport): ClientLink<ClientContext> {
	const streams = new Set(STREAMING_PROCEDURES);
	const url = `${transport.baseUrl.replace(/\/$/, "")}${RPC_PATH}`;
	return new RPCLink({
		url,
		headers: transport.headers,
		...(transport.fetch ? { fetch: transport.fetch } : {}),
		plugins: [
			new BatchLinkPlugin({
				groups: [{ condition: () => true, context: {} }],
				exclude: ({ path }) => streams.has(path.join(".")),
				maxSize: MAX_BATCH,
				url: `${url}/__batch__`,
				mode: "buffered",
			}),
		],
	});
}

export function createQueryUtils(client: ApiClient): ApiQueryUtils {
	return createTanstackQueryUtils(client);
}

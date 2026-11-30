import {
	createApiClient,
	createQueryUtils,
	createQueryClient as createSharedQueryClient,
} from "@nightshift/client";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { SERVER_URL } from "./server-url";

export type ErrorHandler = (client: QueryClient, error: unknown) => boolean;

export function createQueryClient(handle: ErrorHandler): QueryClient {
	return createSharedQueryClient({
		handle,
		show: (error, query) => {
			toast.error(error.message, {
				id: `query-error:${error.message}`,
				action: {
					label: "Try again",
					onClick: () => {
						query.invalidate();
					},
				},
			});
		},
	});
}

export const client = createApiClient({
	baseUrl: SERVER_URL,
	fetch: (request, init) => fetch(request, { ...init, credentials: "include" }),
});

export const orpc = createQueryUtils(client);

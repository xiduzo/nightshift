import { isRecord } from "@nightshift/flows";
import {
	keepPreviousData,
	type Query,
	type QueryClient,
} from "@tanstack/react-query";

import type { ApiQueryUtils } from "../api";
import { runPlaceholder } from "./placeholder";
import type { HoldPreviewInput, RunStatus, RunSummary } from "./types";

const ARTIFACTS_POLL_MS = 15_000;
const HELD_POLL_MS = 60_000;
const HOLD_PREVIEW_FRESH_MS = 5 * 60_000;

export type RunCursor = Pick<RunSummary, "createdAt" | "id" | "lastActivityAt">;

type RunOrder = "started" | "activity";

export function nextRunCursor(
	page: readonly RunCursor[],
	pageSize: number,
): RunCursor | undefined {
	const last = page.at(-1);
	if (!last || page.length < pageSize) return undefined;
	return {
		createdAt: last.createdAt,
		id: last.id,
		lastActivityAt: last.lastActivityAt,
	};
}

const SERVICE_LOG_POLL_MS = 2_000;

function ordersByActivity(queryKey: readonly unknown[]): boolean {
	const options = queryKey[1];
	return (
		isRecord(options) &&
		isRecord(options.input) &&
		options.input.order === "activity"
	);
}

function showsAnyRun(data: unknown, runIds: ReadonlySet<string>): boolean {
	const rows = Array.isArray(data)
		? data
		: isRecord(data) && Array.isArray(data.pages)
			? data.pages.flat()
			: null;
	if (!rows) return true;
	return rows.some(
		(row) => isRecord(row) && typeof row.id === "string" && runIds.has(row.id),
	);
}

export function createRunQueries(orpc: ApiQueryUtils) {
	return {
		getKey: (runId?: string) =>
			orpc.runs.get.key(runId === undefined ? {} : { input: { runId } }),
		stepKey: (runId?: string) =>
			orpc.runs.step.key(runId === undefined ? {} : { input: { runId } }),
		artifactsKey: (runId?: string) =>
			orpc.runs.artifacts.key(runId === undefined ? {} : { input: { runId } }),
		filesKey: (runId?: string) =>
			orpc.runs.files.key(runId === undefined ? {} : { input: { runId } }),
		listsShowing: (runIds: ReadonlySet<string>) => ({
			queryKey: orpc.runs.list.key(),
			predicate: (query: Query) =>
				ordersByActivity(query.queryKey) ||
				showsAnyRun(query.state.data, runIds),
		}),
		serviceLog: (
			runId: string,
			service: { nodeId: string; scopeKey: string },
			running: boolean,
		) => ({
			...orpc.runs.serviceLog.queryOptions({
				input: { runId, nodeId: service.nodeId, scopeKey: service.scopeKey },
			}),
			refetchInterval: running ? SERVICE_LOG_POLL_MS : (false as const),
			meta: { quietErrors: true },
		}),
		everyRun: () => ({
			...orpc.runs.list.queryOptions({ input: {} }),
			meta: { quietRefetchErrors: true },
		}),
		open: () => ({
			...orpc.runs.list.queryOptions({
				input: { statuses: ["running", "waiting", "sleeping"] },
			}),
			meta: { quietRefetchErrors: true },
		}),
		sleeping: () => ({
			...orpc.runs.list.queryOptions({ input: { statuses: ["sleeping"] } }),
			meta: { quietErrors: true },
		}),
		ofProject: (projectId: string, limit?: number) => ({
			...orpc.runs.list.queryOptions({
				input: { projectId, ...(limit !== undefined ? { limit } : {}) },
			}),
			meta: { quietRefetchErrors: true },
		}),
		latest: (limit: number) => ({
			...orpc.runs.list.queryOptions({ input: { limit } }),
			meta: { quietRefetchErrors: true },
		}),
		pages: (
			filter: {
				projectId?: string;
				statuses?: RunStatus[];
				order?: RunOrder;
			},
			pageSize: number,
		) =>
			orpc.runs.list.infiniteOptions({
				input: (cursor: RunCursor | undefined) => ({
					...filter,
					limit: pageSize,
					...(cursor ? { cursor } : {}),
				}),
				initialPageParam: undefined as RunCursor | undefined,
				getNextPageParam: (page) => nextRunCursor(page, pageSize),
				meta: { quietRefetchErrors: true },
			}),
		get: (runId: string, queryClient?: QueryClient) => ({
			...orpc.runs.get.queryOptions({ input: { runId } }),
			...(queryClient
				? { placeholderData: () => runPlaceholder(queryClient, orpc, runId) }
				: {}),
		}),
		step: (runId: string, stepId: string) =>
			orpc.runs.step.queryOptions({ input: { runId, stepId } }),
		artifacts: (runId: string, live: boolean) => ({
			...orpc.runs.artifacts.queryOptions({ input: { runId } }),
			refetchInterval: live ? ARTIFACTS_POLL_MS : (false as const),
			meta: { quietRefetchErrors: true },
		}),
		files: (runId: string, live: boolean) => ({
			...orpc.runs.files.queryOptions({ input: { runId } }),
			refetchInterval: live ? ARTIFACTS_POLL_MS : (false as const),
			meta: { quietRefetchErrors: true },
		}),
		devices: (projectId: string, ownOnly?: boolean) =>
			orpc.runs.devices.queryOptions({
				input: { projectId, ...(ownOnly ? { ownOnly } : {}) },
			}),
		useful: () => orpc.runs.useful.mutationOptions(),
		takeOver: () => orpc.runs.takeOver.mutationOptions(),
		moveTargets: (runId: string) =>
			orpc.runs.moveTargets.queryOptions({ input: { runId } }),
		placements: (projectId: string) =>
			orpc.runs.placements.queryOptions({ input: { projectId } }),
		held: (projectId?: string) => ({
			...orpc.runs.held.queryOptions({
				input: projectId === undefined ? {} : { projectId },
			}),
			refetchInterval: HELD_POLL_MS,
			meta: { quietErrors: true },
		}),
		holdPreview: (input: HoldPreviewInput) => ({
			...orpc.runs.previewHold.queryOptions({ input }),
			staleTime: HOLD_PREVIEW_FRESH_MS,
			placeholderData: keepPreviousData,
		}),
		againPreview: (runId: string) => ({
			...orpc.runs.againPreview.queryOptions({ input: { runId } }),
			meta: { quietErrors: true },
		}),
	};
}

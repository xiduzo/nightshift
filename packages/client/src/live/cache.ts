import {
	type InvalidateQueryFilters,
	matchQuery,
	type QueryClient,
} from "@tanstack/react-query";

import type { ApiQueryUtils } from "../api";
import { type Change, documentOf, savedBy, staleAfter } from "../changes";
import {
	createGateQueries,
	type GateAnswer,
	type GateAnswerResult,
	leavesInbox,
	type OpenGate,
} from "../gates";
import {
	describeNotice,
	followNotifications,
	gateKey,
	type NotificationItem,
	type NotificationWatchClient,
	type PushData,
	routeOf,
	staleGates,
} from "../notifications";
import {
	createRunQueries,
	followRun,
	type RunStreamConnection,
	type RunWatchClient,
	type Wait,
} from "../runs";
import {
	createRunStreamBuffer,
	type RunStreamBatch,
	type Schedule,
	timerSchedule,
} from "./run-buffer";
import {
	type Notice,
	ScreenUnavailable,
	type ShownNotifications,
} from "./shown";

type Read =
	| { kind: "gates" }
	| { kind: "every-run" }
	| { kind: "run"; runId: string }
	| { kind: "progress"; runId: string }
	| { kind: "change"; change: Change };

const GATES: Read = { kind: "gates" };
const ofChange = (change: Change): Read => ({ kind: "change", change });
const ofRun = (runId: string): readonly Read[] => [
	{ kind: "run", runId },
	ofChange("runs"),
];

const ofProgress = (runId: string): readonly Read[] => [
	{ kind: "run", runId },
	{ kind: "progress", runId },
];

const EVERYTHING: readonly Read[] = [
	GATES,
	{ kind: "every-run" },
	...(
		[
			"runs",
			"learnings",
			"flows",
			"flows-history",
			"knowledge",
			"space",
			"device",
			"device-copy",
		] as const
	).map(ofChange),
];

function readsForDocument(name: string): readonly Read[] {
	const kind = documentOf(name);
	return kind ? [ofChange(kind)] : EVERYTHING;
}

function readsAfter(item: NotificationItem): readonly Read[] {
	switch (item.kind) {
		case "run-finished":
		case "run-failed":
			return [...ofRun(item.runId), ofChange("sources")];
		case "run-changed":
			return item.progress ? ofProgress(item.runId) : ofRun(item.runId);
		case "device-wait":
		case "wait-ended":
			return ofRun(item.runId);
		case "gate-opened":
		case "gate-closed":
			return [GATES, ...ofRun(item.runId)];
		case "schedules-changed":
			return [ofChange("pause")];
		case "learnings-changed":
			return [ofChange("learnings")];
		case "projects-changed":
			return [ofChange("projects")];
		case "document-changed":
			return readsForDocument(item.name);
		default:
			return EVERYTHING;
	}
}

const READ_MS = 300;

function reportScreenFailure(error: unknown): void {
	if (error instanceof ScreenUnavailable) return;
	console.error(
		"[live] the notifications on this screen did not update",
		error,
	);
}
const GATES_POLL_MS = 60_000;
const DEFAULT_FLUSH_MS = 50;

export type LiveCacheOptions = {
	queryClient: QueryClient;
	orpc: ApiQueryUtils;
	schedule?: Schedule;
	wait?: Wait;
};

export type FollowHostOptions = {
	client: NotificationWatchClient;
	shown: ShownNotifications;
	phone?: boolean;
	signal: AbortSignal;
};

export type WatchLiveRunOptions = {
	key: string;
	client: RunWatchClient;
	runId: string;
	afterSeq?: number;
	onBatch(batch: RunStreamBatch): void;
	onConnection?(connection: RunStreamConnection): void;
	flushMs?: number;
};

type RunShare = {
	connection: RunStreamConnection;
	listeners: Set<(connection: RunStreamConnection) => void>;
	controller: AbortController;
};

export type LiveCache = {
	followHost(options: FollowHostOptions): Promise<void>;
	gateAnswering(gate: GateAnswer): void;
	gateAnswered(gate: GateAnswer, result: GateAnswerResult): void;
	gateNotAnswered(gate: GateAnswer): void;
	runActed(runId: string): void;
	changed(...changes: Change[]): void;
	watchRun(options: WatchLiveRunOptions): () => void;
};

export function createLiveCache({
	queryClient,
	orpc,
	schedule = timerSchedule,
	wait,
}: LiveCacheOptions): LiveCache {
	const gates = createGateQueries(orpc);
	const runs = createRunQueries(orpc);
	const openKey = gates.open().queryKey;
	let wasLive = false;
	let shown: ShownNotifications | null = null;
	const pending = {
		gates: false,
		everyRun: false,
		details: new Set<string>(),
		steps: new Set<string>(),
		files: new Set<string>(),
		listed: new Set<string>(),
		changes: new Set<Change>(),
	};
	let reading: "idle" | "soon" | "window" = "idle";
	const echoes = new Map<Change, object>();
	let stopPoll: (() => void) | null = null;
	const runShares = new Map<string, RunShare>();
	const answering = new Map<string, OpenGate | null>();

	const withoutAnswering = <G extends OpenGate>(open: G[]): G[] =>
		open.filter((one) => !answering.has(gateKey(one)));

	queryClient.getQueryCache().subscribe((event) => {
		if (answering.size === 0 || event.type !== "updated") return;
		if (!matchQuery({ queryKey: openKey, exact: true }, event.query)) return;
		const open = event.query.state.data as OpenGate[] | undefined;
		if (open && withoutAnswering(open).length !== open.length) {
			queryClient.setQueryData(openKey, (data) =>
				data ? withoutAnswering(data) : data,
			);
		}
	});

	function bringBack(gate: GateAnswer) {
		const key = gateKey(gate);
		const kept = answering.get(key);
		answering.delete(key);
		if (kept) {
			queryClient.setQueryData<OpenGate[]>(openKey, (open) =>
				open?.some((one) => gateKey(one) === key)
					? open
					: [...(open ?? []), kept],
			);
		}
		read([GATES]);
	}

	function holdsGate(runId: string): boolean {
		const open = queryClient.getQueryData<OpenGate[]>(openKey);
		return open?.some((gate) => gate.runId === runId) ?? false;
	}

	const readAfterLanding = new Set<string>();

	queryClient.getQueryCache().subscribe((event) => {
		const { queryHash, queryKey } = event.query;
		if (event.type === "removed") {
			readAfterLanding.delete(queryHash);
			return;
		}
		if (event.type !== "updated" || event.query.state.fetchStatus !== "idle") {
			return;
		}
		if (!readAfterLanding.delete(queryHash)) return;
		void queryClient.invalidateQueries(
			{ queryKey, exact: true },
			{ cancelRefetch: false },
		);
	});

	function readAgain(filters: InvalidateQueryFilters) {
		for (const query of queryClient
			.getQueryCache()
			.findAll({ ...filters, fetchStatus: "fetching" })) {
			readAfterLanding.add(query.queryHash);
		}
		void queryClient.invalidateQueries(filters, { cancelRefetch: false });
	}

	function invalidate(queryKey: readonly unknown[]) {
		readAgain({ queryKey });
	}

	function read(what: readonly Read[]) {
		for (const one of what) {
			switch (one.kind) {
				case "gates":
					pending.gates = true;
					break;
				case "every-run":
					pending.everyRun = true;
					break;
				case "run":
					if (holdsGate(one.runId)) pending.gates = true;
					pending.details.add(one.runId);
					pending.steps.add(one.runId);
					pending.files.add(one.runId);
					break;
				case "progress":
					pending.listed.add(one.runId);
					break;
				case "change":
					pending.changes.add(one.change);
					break;
			}
		}
		if (reading !== "idle") return;
		reading = "soon";
		schedule(readPending, 0);
	}

	function hasPending(): boolean {
		return (
			pending.gates ||
			pending.everyRun ||
			pending.details.size > 0 ||
			pending.steps.size > 0 ||
			pending.files.size > 0 ||
			pending.listed.size > 0 ||
			pending.changes.size > 0
		);
	}

	function readPending() {
		if (reading === "window" && !hasPending()) {
			reading = "idle";
			return;
		}
		reading = "window";
		schedule(readPending, READ_MS);
		const { gates: readGates, everyRun } = pending;
		const details = [...pending.details];
		const steps = [...pending.steps];
		const files = [...pending.files];
		const listed = pending.changes.has("runs") ? null : new Set(pending.listed);
		const stale = staleAfter(pending.changes);
		pending.gates = false;
		pending.everyRun = false;
		pending.details.clear();
		pending.steps.clear();
		pending.files.clear();
		pending.listed.clear();
		pending.changes.clear();
		if (readGates) invalidate(gates.all());
		if (everyRun) {
			invalidate(runs.getKey());
			invalidate(runs.stepKey());
			invalidate(runs.artifactsKey());
			invalidate(runs.filesKey());
		} else {
			for (const runId of details) invalidate(runs.getKey(runId));
			for (const runId of steps) invalidate(runs.stepKey(runId));
			for (const runId of files) invalidate(runs.artifactsKey(runId));
			for (const runId of files) invalidate(runs.filesKey(runId));
		}
		if (listed && listed.size > 0) {
			readAgain(runs.listsShowing(listed));
		}
		for (const path of stale) invalidate([path]);
	}

	function readNow(changes: readonly Change[]) {
		for (const change of changes) {
			if (pending.changes.delete(change)) continue;
			const echo = {};
			echoes.set(change, echo);
			schedule(() => {
				if (echoes.get(change) === echo) echoes.delete(change);
			}, READ_MS);
		}
		for (const path of staleAfter(changes)) invalidate([path]);
	}

	async function clearStale(open: readonly OpenGate[], readAt: number) {
		const screen = shown;
		if (!screen) return;
		try {
			const listed = await screen.list();
			for (const stale of staleGates(listed, open, readAt)) {
				await stale.dismiss();
			}
		} catch (error) {
			reportScreenFailure(error);
		}
	}

	async function close(key: string) {
		try {
			await shown?.close(key);
		} catch (error) {
			reportScreenFailure(error);
		}
	}

	async function describe(
		item: Extract<NotificationItem, { alert: boolean }>,
	): Promise<{ title: string; body?: string }> {
		if (item.kind === "device-wait") {
			return { title: item.title, ...(item.body ? { body: item.body } : {}) };
		}
		try {
			if (item.kind === "gate-opened") {
				pending.gates = false;
				const open = await queryClient.fetchQuery({
					...gates.open(),
					staleTime: 0,
				});
				const gate = open.find(
					(one) => one.runId === item.runId && one.stepId === item.stepId,
				);
				if (gate) return describeNotice({ kind: item.kind, gate });
			} else {
				pending.details.delete(item.runId);
				const run = await queryClient.fetchQuery({
					...runs.get(item.runId),
					staleTime: 0,
				});
				return describeNotice({ kind: item.kind, run });
			}
		} catch {}
		return { title: item.title };
	}

	async function tell(item: Extract<NotificationItem, { alert: boolean }>) {
		const data: PushData = {
			kind: item.kind,
			key: item.key,
			spaceId: item.spaceId,
			runId: item.runId,
			stepId: item.stepId,
		};
		const notice: Notice = {
			data,
			route: routeOf(data),
			title: item.title,
			describe: () => describe(item),
		};
		try {
			await shown?.show(notice);
		} catch (error) {
			reportScreenFailure(error);
		}
	}

	function onItem(item: NotificationItem) {
		read(
			readsAfter(item).filter(
				(one) => one.kind !== "change" || !echoes.delete(one.change),
			),
		);
		switch (item.kind) {
			case "gate-closed":
			case "wait-ended":
				void close(item.key);
				return;
			case "gate-opened":
			case "run-finished":
			case "run-failed":
			case "device-wait":
				if (item.alert) void tell(item);
				return;
		}
	}

	function pollGates() {
		stopPoll = schedule(() => {
			read([GATES]);
			pollGates();
		}, GATES_POLL_MS);
	}

	function stopPolling() {
		stopPoll?.();
		stopPoll = null;
	}

	function onConnection(connection: RunStreamConnection) {
		if (connection !== "live") {
			if (!stopPoll) pollGates();
			return;
		}
		stopPolling();
		if (wasLive) read(EVERYTHING);
		wasLive = true;
	}

	return {
		async followHost({ client, shown: screen, phone = false, signal }) {
			shown = screen;
			const stop = queryClient.getQueryCache().subscribe((event) => {
				if (event.type !== "updated" || event.action.type !== "success") {
					return;
				}
				if (!matchQuery({ queryKey: openKey, exact: true }, event.query)) {
					return;
				}
				const { data, dataUpdatedAt } = event.query.state;
				if (data) void clearStale(data as OpenGate[], dataUpdatedAt);
			});
			const known = queryClient.getQueryState<OpenGate[]>(openKey);
			if (known?.data) void clearStale(known.data, known.dataUpdatedAt);
			const stopSaves = queryClient.getMutationCache().subscribe((event) => {
				if (event.type !== "updated" || event.action.type !== "success") {
					return;
				}
				const [route] = event.mutation.options.mutationKey ?? [];
				if (!Array.isArray(route)) return;
				const changes = savedBy(route);
				if (changes.length > 0) readNow(changes);
			});
			try {
				await followNotifications({
					client,
					phone,
					signal,
					onItem,
					onConnection,
					...(wait ? { wait } : {}),
				});
			} finally {
				stop();
				stopSaves();
				stopPolling();
			}
		},

		gateAnswering(gate) {
			const key = gateKey(gate);
			const open = queryClient.getQueryData<OpenGate[]>(openKey);
			answering.set(key, open?.find((one) => gateKey(one) === key) ?? null);
			queryClient.setQueryData<OpenGate[]>(openKey, (open) =>
				open ? withoutAnswering(open) : open,
			);
		},

		gateAnswered(gate, result) {
			if (!leavesInbox(result)) {
				bringBack(gate);
				return;
			}
			const key = gateKey(gate);
			answering.delete(key);
			queryClient.setQueryData<OpenGate[]>(openKey, (open) =>
				open?.filter((one) => gateKey(one) !== key),
			);
			read([GATES, ...ofRun(gate.runId)]);
			void close(key);
		},

		gateNotAnswered(gate) {
			bringBack(gate);
		},

		runActed(runId) {
			read(ofRun(runId));
		},

		changed(...changes) {
			readNow(changes);
		},

		watchRun({
			key,
			onBatch,
			onConnection,
			flushMs = DEFAULT_FLUSH_MS,
			...follow
		}) {
			const share = runShares.get(key) ?? startRunShare();
			const listen = onConnection ?? (() => {});
			share.listeners.add(listen);
			if (share.connection !== "connecting") listen(share.connection);
			return () => {
				share.listeners.delete(listen);
				if (share.listeners.size > 0) return;
				if (runShares.get(key) === share) runShares.delete(key);
				share.controller.abort();
			};

			function startRunShare(): RunShare {
				const share: RunShare = {
					connection: "connecting",
					listeners: new Set(),
					controller: new AbortController(),
				};
				runShares.set(key, share);
				const { signal } = share.controller;
				const buffer = createRunStreamBuffer({
					flushMs,
					schedule,
					lastSeq: follow.afterSeq ?? null,
					onFlush: onBatch,
				});
				const stop = () => buffer.stop({ flush: true });
				signal.addEventListener("abort", stop, { once: true });
				void followRun({
					...follow,
					signal,
					...(wait ? { wait } : {}),
					onEntry: buffer.entry,
					onStep: buffer.step,
					onStatus: buffer.status,
					onConnection(connection) {
						share.connection = connection;
						for (const listener of share.listeners) listener(connection);
					},
				}).finally(() => {
					stop();
					if (runShares.get(key) === share) runShares.delete(key);
				});
				return share;
			}
		},
	};
}

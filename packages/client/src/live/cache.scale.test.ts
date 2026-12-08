import { afterEach, describe, expect, test } from "bun:test";
import {
	InfiniteQueryObserver,
	type InfiniteQueryObserverOptions,
	QueryObserver,
	type QueryObserverOptions,
} from "@tanstack/react-query";
import { createApiClient, createQueryUtils } from "../api";
import { createQueryClient } from "../api/query-client";
import { createDashboardQueries } from "../dashboard";
import type {
	NotificationItem,
	NotificationWatchClient,
} from "../notifications";
import { createProjectQueries } from "../projects";
import { createRunQueries } from "../runs";
import { createScheduleQueries } from "../schedules";
import { createLiveCache } from "./cache";
import type { Schedule } from "./run-buffer";
import type { ShownNotifications } from "./shown";

function handSchedule() {
	const waiting: { run: () => void; ms: number }[] = [];
	const schedule: Schedule = (run, ms) => {
		const item = { run, ms };
		waiting.push(item);
		return () => {
			const at = waiting.indexOf(item);
			if (at >= 0) waiting.splice(at, 1);
		};
	};
	const due = (ms: number) => {
		for (const item of waiting.filter((one) => one.ms === ms)) {
			waiting.splice(waiting.indexOf(item), 1);
			item.run();
		}
	};
	return { schedule, due };
}

const calls: string[] = [];

const orpc = createQueryUtils(
	createApiClient({
		link: {
			call: (path, input) => {
				const name = path.join(".");
				calls.push(name);
				if (name !== "runs.list") return Promise.resolve({ id: "hot" });
				const cursor = (input as { cursor?: { id: string } } | undefined)
					?.cursor;
				const index = cursor ? Number(cursor.id.slice(1)) + 1 : 0;
				return Promise.resolve([
					{ id: `p${index}`, createdAt: 1_000_000 - index },
				]);
			},
		},
	}),
);

const runs = createRunQueries(orpc);

function changed(runId: string, progress = false): NotificationItem {
	return { kind: "run-changed", spaceId: "s1", runId, progress, at: 3 };
}

function fakeHost() {
	const controller = new AbortController();
	const queue: NotificationItem[][] = [];
	let wake: (() => void) | null = null;
	const client: NotificationWatchClient = {
		notifications: {
			async watch() {
				return (async function* () {
					while (!controller.signal.aborted) {
						const items = queue.shift();
						if (items) {
							yield* items;
							continue;
						}
						await new Promise<void>((resolve) => {
							wake = resolve;
						});
					}
				})();
			},
		},
	};
	return {
		client,
		signal: controller.signal,
		async send(...items: NotificationItem[]) {
			queue.push(items);
			wake?.();
			await Bun.sleep(0);
		},
		stop() {
			controller.abort();
			wake?.();
		},
	};
}

const screen: ShownNotifications = {
	show: () => {},
	close: () => {},
	list: async () => [],
};

const hosts: ReturnType<typeof fakeHost>[] = [];
afterEach(() => {
	for (const host of hosts.splice(0)) host.stop();
});

async function idle(client: ReturnType<typeof createQueryClient>) {
	for (let i = 0; i < 30 && client.isFetching() > 0; i++) await Bun.sleep(0);
}

describe("a burst of run updates", () => {
	test("reads the open list once, and only the run that is on screen", async () => {
		const queryClient = createQueryClient();
		await queryClient.fetchQuery(runs.everyRun());
		await queryClient.fetchQuery(runs.get("hot"));
		for (let i = 0; i < 400; i++) {
			queryClient.setQueryData(
				runs.get(`r${i}`).queryKey as readonly unknown[],
				{ id: `r${i}` },
			);
		}
		const list = new QueryObserver(
			queryClient,
			runs.everyRun() as QueryObserverOptions,
		);
		const detail = new QueryObserver(
			queryClient,
			runs.get("hot") as QueryObserverOptions,
		);
		const stopList = list.subscribe(() => {});
		const stopDetail = detail.subscribe(() => {});
		calls.length = 0;

		const timers = handSchedule();
		const live = createLiveCache({
			queryClient,
			orpc,
			schedule: timers.schedule,
		});
		const host = fakeHost();
		hosts.push(host);
		const followed = live.followHost({
			client: host.client,
			shown: screen,
			signal: host.signal,
		});
		await Bun.sleep(0);
		const started = performance.now();
		await host.send(
			...Array.from({ length: 40 }, (_, i) =>
				changed(i === 0 ? "hot" : `r${i}`),
			),
		);
		timers.due(0);
		timers.due(300);
		await idle(queryClient);
		expect(performance.now() - started).toBeLessThan(500);
		expect(calls.filter((name) => name === "runs.list")).toHaveLength(1);
		expect(calls.filter((name) => name === "runs.get")).toHaveLength(1);

		stopList();
		stopDetail();
		host.stop();
		await followed;
	}, 20_000);

	test("refetches each loaded page of a run list, not the square of them", async () => {
		const queryClient = createQueryClient();
		const options = runs.pages({}, 1);
		const pageCount = 8;
		const pages = [];
		const pageParams: ({ id: string; createdAt: number } | undefined)[] = [
			undefined,
		];
		for (let i = 0; i < pageCount; i++) {
			pages.push([{ id: `p${i}`, createdAt: 1_000_000 - i }]);
			if (i < pageCount - 1) {
				pageParams.push({ id: `p${i}`, createdAt: 1_000_000 - i });
			}
		}
		queryClient.setQueryData(options.queryKey as readonly unknown[], {
			pages,
			pageParams,
		});
		const observer = new InfiniteQueryObserver(
			queryClient,
			options as InfiniteQueryObserverOptions,
		);
		const stop = observer.subscribe(() => {});
		calls.length = 0;

		const timers = handSchedule();
		const live = createLiveCache({
			queryClient,
			orpc,
			schedule: timers.schedule,
		});
		const host = fakeHost();
		hosts.push(host);
		const followed = live.followHost({
			client: host.client,
			shown: screen,
			signal: host.signal,
		});
		await Bun.sleep(0);
		await host.send(changed("hot"));
		timers.due(0);
		timers.due(300);
		await idle(queryClient);
		const lists = calls.filter((name) => name === "runs.list").length;
		expect(lists).toBe(pageCount);
		expect(lists).toBeLessThan(pageCount * pageCount);

		stop();
		host.stop();
		await followed;
	}, 20_000);

	test("a run of 40 steps reads the summaries at its start and its end, and they are fresh after it ends", async () => {
		const server = { status: "none", steps: 0 };
		const fetched = new Map<string, number>();
		const answer = () => ({ ...server });
		const host = createQueryUtils(
			createApiClient({
				link: {
					call: (path, input) => {
						const name = path.join(".");
						const statuses = (input as { statuses?: unknown } | undefined)
							?.statuses;
						const key = statuses ? `${name} open` : name;
						fetched.set(key, (fetched.get(key) ?? 0) + 1);
						if (name === "runs.list") {
							return Promise.resolve(
								server.status === "none" ||
									(statuses && server.status !== "running")
									? []
									: [{ id: "long", ...answer() }],
							);
						}
						return Promise.resolve(answer());
					},
				},
			}),
		);
		const queryClient = createQueryClient();
		const reads = {
			dashboard: createDashboardQueries(host).summary(),
			projects: createProjectQueries(host).list(),
			schedules: createScheduleQueries(host).list("p1"),
			open: createRunQueries(host).open(),
			detail: createRunQueries(host).get("long"),
		};
		const stops = Object.values(reads).map((options) =>
			new QueryObserver(queryClient, options as QueryObserverOptions).subscribe(
				() => {},
			),
		);
		const timers = handSchedule();
		const live = createLiveCache({
			queryClient,
			orpc: host,
			schedule: timers.schedule,
		});
		const notices = fakeHost();
		hosts.push(notices);
		const followed = live.followHost({
			client: notices.client,
			shown: screen,
			signal: notices.signal,
		});
		await idle(queryClient);
		fetched.clear();

		const land = async (item: NotificationItem) => {
			await notices.send(item);
			timers.due(0);
			timers.due(300);
			await idle(queryClient);
		};
		server.status = "running";
		await land(changed("long"));
		for (let step = 0; step < 40; step++) {
			server.steps += 1;
			await land(changed("long", true));
			await land(changed("long", true));
		}
		server.status = "finished";
		await land({
			kind: "run-finished",
			key: "long:end",
			spaceId: "s1",
			runId: "long",
			stepId: null,
			title: "A run finished",
			alert: false,
			at: 4,
		});

		expect(Object.fromEntries(fetched)).toEqual({
			"dashboard.summary": 2,
			"projects.list": 2,
			"schedules.list": 2,
			"runs.list open": 82,
			"runs.get": 82,
		});
		const final = { status: "finished", steps: 40 };
		for (const options of [reads.dashboard, reads.projects, reads.schedules]) {
			expect(
				queryClient.getQueryData(options.queryKey as readonly unknown[]),
			).toEqual(final);
		}
		expect(
			queryClient.getQueryData(reads.open.queryKey as readonly unknown[]),
		).toEqual([]);
		expect(
			queryClient.getQueryData(reads.detail.queryKey as readonly unknown[]),
		).toEqual(final);

		for (const stop of stops) stop();
		notices.stop();
		await followed;
	}, 20_000);
});

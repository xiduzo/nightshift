import { now as timeNow } from "@nightshift/time";
import { parseDeviceWaitKey, parseGateKey } from "../contract";
import type { NoticeKind } from "../deliveries";
import type {
	InAppTarget,
	NotificationChannel,
	NotificationMessage,
} from "./channel";

export type InAppItem =
	| {
			kind: Exclude<NoticeKind, "schedule-missed" | "flow-needs-a-look">;
			key: string;
			spaceId: string;
			runId: string;
			stepId: string | null;
			title: string;
			body?: string;
			alert: boolean;
			at: number;
	  }
	| {
			kind: "gate-closed";
			key: string;
			runId: string;
			stepId: string;
			at: number;
	  }
	| {
			kind: "wait-ended";
			key: string;
			runId: string;
			stepId: string;
			at: number;
	  }
	| {
			kind: "run-changed";
			spaceId: string;
			runId: string;
			progress: boolean;
			at: number;
	  }
	| {
			kind: "schedules-changed";
			spaceId: string;
			projectId: string;
			at: number;
	  }
	| {
			kind: "learnings-changed";
			spaceId: string;
			projectId: string;
			at: number;
	  }
	| {
			kind: "projects-changed";
			spaceId: string;
			at: number;
	  }
	| {
			kind: "document-changed";
			name: string;
			spaceId: string | null;
			at: number;
	  };

const DEFAULT_RECENT_MS = 60_000;

export type WatchOptions = {
	here?: boolean;
	phone?: boolean;
};

export type InAppChannel = NotificationChannel<InAppTarget> & {
	watch(
		personId: string,
		signal: AbortSignal,
		options?: WatchOptions,
	): AsyncGenerator<InAppItem>;
	runChanged(
		target: InAppTarget,
		run: { spaceId: string; runId: string; progress: boolean },
	): void;
	schedulesChanged(
		target: InAppTarget,
		change: { spaceId: string; projectId: string },
	): void;
	learningsChanged(
		target: InAppTarget,
		project: { spaceId: string; projectId: string },
	): void;
	projectsChanged(target: InAppTarget, space: { spaceId: string }): void;
	documentChanged(
		target: InAppTarget,
		change: { name: string; spaceId: string | null },
	): void;
	isActive(personId: string): boolean;
	isActiveHere(personId: string): boolean;
};

export function createInAppChannel(
	options: { now?: () => number; recentMs?: number } = {},
): InAppChannel {
	const now = options.now ?? timeNow;
	const recentMs = options.recentMs ?? DEFAULT_RECENT_MS;
	const listeners = new Map<string, Set<(item: InAppItem) => void>>();
	const left = new Map<string, number>();
	const hereOpen = new Map<string, number>();
	const leftHere = new Map<string, number>();

	function publish(personId: string, item: InAppItem): void {
		for (const listener of [...(listeners.get(personId) ?? [])]) {
			try {
				listener(item);
			} catch {}
		}
	}

	return {
		async send(target, message: NotificationMessage) {
			if (
				message.kind === "gates-waiting" ||
				message.kind === "schedule-missed" ||
				message.kind === "flow-needs-a-look" ||
				message.spaceId === null ||
				message.runId === null
			) {
				return "sent";
			}
			publish(target.personId, {
				kind: message.kind,
				key: message.key,
				spaceId: message.spaceId,
				runId: message.runId,
				stepId: message.stepId,
				title: message.title,
				...(message.body ? { body: message.body } : {}),
				alert: message.alert,
				at: message.at,
			});
			return "sent";
		},

		async withdraw(target, key) {
			const gate = parseGateKey(key);
			if (gate) {
				publish(target.personId, {
					kind: "gate-closed",
					key,
					...gate,
					at: now(),
				});
				return;
			}
			const wait = parseDeviceWaitKey(key);
			if (wait) {
				publish(target.personId, {
					kind: "wait-ended",
					key,
					...wait,
					at: now(),
				});
			}
		},

		runChanged(target, run) {
			publish(target.personId, { kind: "run-changed", ...run, at: now() });
		},

		schedulesChanged(target, change) {
			publish(target.personId, {
				kind: "schedules-changed",
				...change,
				at: now(),
			});
		},

		learningsChanged(target, project) {
			publish(target.personId, {
				kind: "learnings-changed",
				...project,
				at: now(),
			});
		},

		projectsChanged(target, space) {
			publish(target.personId, {
				kind: "projects-changed",
				...space,
				at: now(),
			});
		},

		documentChanged(target, change) {
			publish(target.personId, {
				kind: "document-changed",
				...change,
				at: now(),
			});
		},

		isActive(personId) {
			if ((listeners.get(personId)?.size ?? 0) > 0) return true;
			const at = left.get(personId);
			return at !== undefined && now() - at < recentMs;
		},

		isActiveHere(personId) {
			if ((hereOpen.get(personId) ?? 0) > 0) return true;
			const at = leftHere.get(personId);
			return at !== undefined && now() - at < recentMs;
		},

		async *watch(personId, signal, options = {}) {
			const here = options.here === true;
			if (here) hereOpen.set(personId, (hereOpen.get(personId) ?? 0) + 1);
			const queue: InAppItem[] = [];
			let wake: (() => void) | null = null;
			const notify = () => {
				const resolve = wake;
				wake = null;
				resolve?.();
			};
			const listener = (item: InAppItem) => {
				queue.push(item);
				notify();
			};
			let set = listeners.get(personId);
			if (!set) {
				set = new Set();
				listeners.set(personId, set);
			}
			set.add(listener);
			signal.addEventListener("abort", notify, { once: true });
			try {
				while (!signal.aborted) {
					const item = queue.shift();
					if (item) {
						yield item;
						continue;
					}
					await new Promise<void>((resolve) => {
						wake = resolve;
					});
				}
			} finally {
				signal.removeEventListener("abort", notify);
				const current = listeners.get(personId);
				current?.delete(listener);
				if (current?.size === 0) listeners.delete(personId);
				if (options.phone !== true) left.set(personId, now());
				if (here) {
					const count = (hereOpen.get(personId) ?? 1) - 1;
					if (count > 0) hereOpen.set(personId, count);
					else hereOpen.delete(personId);
					leftHere.set(personId, now());
				}
			}
		},
	};
}

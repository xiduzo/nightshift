import type {
	LandedFact,
	ScheduleMissed,
	SevereTurn,
} from "@nightshift/engine";
import type { VapidKeys, WebPushSender } from "../channels";
import type { WebPushPayload, WebPushRequest } from "../channels/web-push";
import type { RunEventSource } from "../notifications/notifier";
import type { RunRef } from "../notifications/notifier/domain/facts";
import type { OpenGateRef } from "../notifications/notifier/domain/gate-tracker";

export type FakeRunEvents = {
	source: RunEventSource;
	setOpen(spaceId: string, gates: OpenGateRef[]): void;
	setRun(runId: string, run: RunRef): void;
	land(facts: readonly LandedFact[]): void;
	miss(missed: ScheduleMissed): void;
	setSevere(runId: string, turn: SevereTurn | null): void;
};

export function fakeRunEvents(): FakeRunEvents {
	const open = new Map<string, OpenGateRef[]>();
	const runs = new Map<string, RunRef>();
	const severe = new Map<string, SevereTurn>();
	const listeners = new Set<(facts: readonly LandedFact[]) => void>();
	const missedListeners = new Set<(missed: ScheduleMissed) => void>();
	return {
		source: {
			subscribe(listener) {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
			openGates: async (spaceId) => [...(open.get(spaceId) ?? [])],
			run: async (_spaceId, runId) => runs.get(runId) ?? null,
			onScheduleMissed(listener) {
				missedListeners.add(listener);
				return () => missedListeners.delete(listener);
			},
			severeTurn: async (_spaceId, runId) => severe.get(runId) ?? null,
		},
		setOpen: (spaceId, gates) => open.set(spaceId, gates),
		setRun: (runId, run) => runs.set(runId, run),
		land(facts) {
			for (const listener of [...listeners]) listener(facts);
		},
		miss(missed) {
			for (const listener of [...missedListeners]) listener(missed);
		},
		setSevere(runId, turn) {
			if (turn) severe.set(runId, turn);
			else severe.delete(runId);
		},
	};
}

export type FakeWebPushSender = {
	send: WebPushSender;
	requests: WebPushRequest[];
	payloads(): WebPushPayload[];
	answer(endpoint: string, statusCode: number): void;
};

export function fakeWebPushSender(): FakeWebPushSender {
	const requests: WebPushRequest[] = [];
	const answers = new Map<string, number>();
	return {
		requests,
		async send(request) {
			requests.push(request);
			return {
				statusCode: answers.get(request.subscription.endpoint) ?? 201,
			};
		},
		payloads: () =>
			requests.map((r) => JSON.parse(r.payload) as WebPushPayload),
		answer: (endpoint, statusCode) => answers.set(endpoint, statusCode),
	};
}

export function fakeVapidKeys(): { generate(): VapidKeys; made: number } {
	const counter = {
		made: 0,
		generate(): VapidKeys {
			counter.made += 1;
			return {
				publicKey: `public-${counter.made}`,
				privateKey: `private-${counter.made}`,
			};
		},
	};
	return counter;
}

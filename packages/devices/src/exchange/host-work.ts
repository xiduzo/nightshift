import type { Caller } from "../contract";
import { forbidden, type HostExchangeDeps, STARTS_RUNS } from "./host-deps";
import type { HostExchange } from "./types";

export function hostWork(
	deps: Pick<HostExchangeDeps, "engine" | "registry" | "selfId" | "work">,
): Pick<HostExchange, "work" | "workReply" | "call" | "stop" | "reachable"> {
	const { engine, registry } = deps;
	const stops = new Map<string, AbortController>();
	const stopKey = (caller: Caller, id: string) =>
		JSON.stringify([caller.deviceId, id]);

	return {
		async *work(caller, input, signal) {
			yield* deps.work.take(
				caller.deviceId,
				signal ?? new AbortController().signal,
				input.running,
			);
		},

		async workReply(caller, input) {
			return { known: deps.work.reply(caller.deviceId, input) };
		},

		async *call(caller, { deviceId, request, stopId }, signal) {
			const key = stopId === undefined ? null : stopKey(caller, stopId);
			const stop = new AbortController();
			if (key) stops.set(key, stop);
			try {
				if (request.personId !== caller.personId) {
					forbidden("A device may ask only for its own Person's runs.");
				}
				await caller.may(request.spaceId, STARTS_RUNS);
				if (deviceId === deps.selfId) {
					const ended = signal ?? new AbortController().signal;
					yield* engine.admission.serve(
						request,
						{ keptHere: true },
						key ? AbortSignal.any([ended, stop.signal]) : ended,
					);
					return;
				}
				const paired = await registry.get(deviceId);
				if (
					!paired ||
					paired.revokedAt ||
					(paired.ownerId !== caller.personId &&
						!(await offersInto(deviceId, request.spaceId)))
				) {
					yield {
						kind: "error",
						message:
							"That device is not one of yours on this Host, and it offers nothing to this Space.",
					};
					return;
				}
				yield* deps.work.call(
					deviceId,
					request,
					signal,
					key ? stop.signal : undefined,
				);
			} finally {
				if (key && stops.get(key) === stop) stops.delete(key);
			}
		},

		async stop(caller, { id }) {
			const stop = stops.get(stopKey(caller, id));
			stop?.abort();
			return { known: stop !== undefined };
		},

		async reachable(caller, { deviceId }) {
			if (deviceId === deps.selfId) return true;
			const paired = await registry.get(deviceId);
			if (!paired || paired.revokedAt) return false;
			if (paired.ownerId !== caller.personId) {
				let offering = false;
				for (const space of await caller.spaces()) {
					if (await offersInto(deviceId, space)) offering = true;
				}
				if (!offering) return false;
			}
			return deps.work.online(deviceId, "");
		},
	};

	async function offersInto(deviceId: string, spaceId: string) {
		return (await engine.offers.list(spaceId)).some(
			(o) => o.deviceId === deviceId,
		);
	}
}

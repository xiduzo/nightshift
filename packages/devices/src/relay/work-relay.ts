import { randomUUID } from "node:crypto";
import { Refusal } from "@nightshift/refusal";
import type { WorkRelay } from "../contract";
import type { DeviceLinks, HostSpaces } from "../links";
import type { WorkHub } from "../work";
import { createSpaceRoutes } from "./route";

const STOP_DEADLINE_MS = 10_000;

export function createWorkRelay(deps: {
	hub: Pick<WorkHub, "call" | "online">;
	engine(): { hostSpaces: Pick<HostSpaces, "hostOf"> };
	links(): Pick<DeviceLinks, "get">;
}): WorkRelay {
	const { route } = createSpaceRoutes({
		hostOf: (spaceId) => deps.engine().hostSpaces.hostOf(spaceId),
		links: deps.links,
	});

	return {
		stops: true,
		async *call(deviceId, request, signal, stop) {
			const to = await route(request.spaceId);
			if (to.at === "here") {
				yield* deps.hub.call(deviceId, request, signal, stop);
				return;
			}
			if (to.at === "unreachable") {
				yield { kind: "error", message: to.because.message, offline: true };
				return;
			}
			const { call } = request;
			if (call.kind === "secret") {
				yield { kind: "error", message: "A run does not move secrets." };
				return;
			}
			const stopId = stop ? randomUUID() : undefined;
			const closed = new AbortController();
			const ends = AbortSignal.any([
				closed.signal,
				...(signal ? [signal] : []),
			]);
			const onStop = () => {
				if (stopId === undefined) return;
				void to
					.ask(
						(client, late) =>
							client.devices.stop({ id: stopId }, { signal: late }),
						{ deadlineMs: STOP_DEADLINE_MS },
					)
					.then(
						({ known }) => {
							if (!known) closed.abort();
						},
						() => closed.abort(),
					);
			};
			try {
				const replies = await to.client.devices.call(
					{
						deviceId,
						request: { ...request, call },
						...(stopId === undefined ? {} : { stopId }),
					},
					{ signal: ends },
				);
				if (stopId !== undefined) {
					if (stop?.aborted) onStop();
					else stop?.addEventListener("abort", onStop, { once: true });
				}
				for await (const reply of replies) yield reply;
			} catch (error) {
				if (ends.aborted) return;
				if (!(error instanceof Refusal)) {
					console.warn(
						`[devices] the Host ${to.hostId} stopped answering a call:`,
						error,
					);
				}
				yield {
					kind: "error",
					message:
						error instanceof Refusal
							? error.message
							: "The computer that keeps this Space stopped answering.",
					offline: true,
				};
			} finally {
				stop?.removeEventListener("abort", onStop);
			}
		},

		async online(deviceId, spaceId) {
			const to = await route(spaceId);
			if (to.at === "here") return deps.hub.online(deviceId, spaceId);
			if (to.at === "unreachable") return false;
			return to.client.devices.reachable({ deviceId }).catch(() => false);
		},
	};
}

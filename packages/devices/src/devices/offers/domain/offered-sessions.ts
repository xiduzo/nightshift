import type { WorkRelay } from "../../../contract";

type OfferedSession = {
	runId: string;
	deviceId: string;
	spaceId: string;
	profile: string;
};

export type OfferRef = {
	spaceId: string;
	deviceId: string;
	profile: string;
};

export function createOfferedSessions() {
	const running = new Map<symbol, OfferedSession>();

	function track(entry: OfferedSession): () => void {
		const key = Symbol(entry.runId);
		running.set(key, entry);
		return () => running.delete(key);
	}

	return {
		relay(work: WorkRelay): WorkRelay {
			return {
				online: (deviceId, spaceId) => work.online(deviceId, spaceId),
				...(work.stops ? { stops: true } : {}),
				async *call(deviceId, request, signal, stop) {
					const { call } = request;
					const untrack =
						call.kind === "session" &&
						"offered" in call.input &&
						request.runId !== null
							? track({
									runId: request.runId,
									deviceId,
									spaceId: request.spaceId,
									profile: call.input.offered.profile,
								})
							: null;
					try {
						yield* work.call(deviceId, request, signal, stop);
					} finally {
						untrack?.();
					}
				},
			};
		},

		runsUnder(offer: OfferRef): string[] {
			return [
				...new Set(
					[...running.values()]
						.filter(
							(e) =>
								e.spaceId === offer.spaceId &&
								e.deviceId === offer.deviceId &&
								e.profile === offer.profile,
						)
						.map((e) => e.runId),
				),
			];
		},
	};
}

export type OfferedSessions = ReturnType<typeof createOfferedSessions>;

import { lifetimeOf } from "@nightshift/engine/testing";
import { createPeerEngine } from "../wire-peers-engine";

export const createTestPeerEngine: typeof createPeerEngine = (
	options,
	internals = {},
) => {
	const { signal } = lifetimeOf(options.db);
	return createPeerEngine(options, {
		...internals,
		signal: internals.signal
			? AbortSignal.any([internals.signal, signal])
			: signal,
	});
};

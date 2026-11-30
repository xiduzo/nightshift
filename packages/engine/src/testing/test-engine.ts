import { createEngine } from "../wire";
import { lifetimeOf } from "./test-support";

export const createTestEngine: typeof createEngine = (deps, internals = {}) => {
	const { signal } = lifetimeOf(deps.db);
	return createEngine(deps, {
		...internals,
		signal: internals.signal
			? AbortSignal.any([internals.signal, signal])
			: signal,
	});
};

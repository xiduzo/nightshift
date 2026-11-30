import { AsyncLocalStorage } from "node:async_hooks";

type Applying = { commandId: string; runId: string; stamped: boolean };

const applying = new AsyncLocalStorage<Applying>();

export function asCommand<T>(
	command: { id: string; runId: string },
	fn: () => Promise<T>,
): Promise<T> {
	return applying.run(
		{ commandId: command.id, runId: command.runId, stamped: false },
		fn,
	);
}

export async function stampedAppend<P extends object, R>(
	runId: string | null | undefined,
	payload: P,
	append: (payload: P) => Promise<R>,
): Promise<R> {
	const command = applying.getStore();
	if (!command || command.stamped || !runId || command.runId !== runId) {
		return append(payload);
	}
	command.stamped = true;
	try {
		return await append({ ...payload, commandId: command.commandId });
	} catch (error) {
		command.stamped = false;
		throw error;
	}
}

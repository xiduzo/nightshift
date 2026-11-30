import { inMemoryCredentials } from "./in-memory-credentials";

export function inMemoryLoginPorts() {
	return {
		credentials: inMemoryCredentials(),
	};
}

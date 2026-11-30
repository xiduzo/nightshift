import { findToken } from "../../application/find-token";
import { createTokenCell } from "../../domain/local-token";
import { inMemorySessions } from "./in-memory-sessions";

export function inMemoryLocalSessionPorts() {
	const sessions = inMemorySessions();
	const ports = {
		sessions,
		token: createTokenCell(),
		now: () => sessions.now,
	};
	return { ...ports, findToken: findToken(ports) };
}

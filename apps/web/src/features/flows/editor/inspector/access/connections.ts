import type { Connection } from "@/shared/api";

export type DaemonConnection = Connection;

export function connectionKind(connection: DaemonConnection): string {
	return "command" in connection.server ? "Local command" : "Remote URL";
}

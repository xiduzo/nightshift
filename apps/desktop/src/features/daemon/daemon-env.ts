import {
	type DaemonEnv,
	prepareDaemonEnv as prepare,
} from "@nightshift/daemon";
import { shellPath } from "shell-path";

export type ShellPathRead = Promise<string | undefined>;

const USUAL_BIN_FOLDERS = ["/opt/homebrew/bin", "/usr/local/bin"];

export function readShellPath(): ShellPathRead {
	return shellPath().catch(() => undefined);
}

export async function prepareDaemonEnv(
	daemonUrl: string,
	port: number,
	shell: ShellPathRead,
): Promise<DaemonEnv> {
	process.env.PATH =
		(await shell) ||
		[process.env.PATH, ...USUAL_BIN_FOLDERS].filter(Boolean).join(":");
	return prepare({ port, url: daemonUrl, uiOrigin: "http://localhost:3001" })
		.env;
}

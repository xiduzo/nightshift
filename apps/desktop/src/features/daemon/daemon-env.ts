import {
	type DaemonEnv,
	prepareDaemonEnv as prepare,
} from "@nightshift/daemon";
import fixPath from "fix-path";

export function prepareDaemonEnv(daemonUrl: string, port: number): DaemonEnv {
	fixPath();
	return prepare({ port, url: daemonUrl, uiOrigin: "http://localhost:3001" })
		.env;
}

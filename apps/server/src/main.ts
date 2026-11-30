import "varlock/auto-load";

import { daemonPort, ListenError, startDaemon } from "@nightshift/daemon";
import { Refusal } from "@nightshift/refusal";

import { ENV } from "./env";

const entry = globalThis as { nightshiftDevEntryStarted?: true };
const reload = entry.nightshiftDevEntryStarted === true;

try {
	await startDaemon({
		env: ENV,
		port: daemonPort(),
		oneListener: true,
		desktop: "system",
	});
	entry.nightshiftDevEntryStarted = true;
} catch (error) {
	const refused = error instanceof Refusal && !reload;
	if (!(error instanceof ListenError || refused)) throw error;
	console.error(error.message);
	process.exit(1);
}

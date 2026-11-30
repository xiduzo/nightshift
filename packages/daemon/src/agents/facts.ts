import { pathPrograms } from "@nightshift/agents";
import { findProgram } from "@nightshift/agents/types";
import type { Database } from "@nightshift/db";
import { type DeviceDocument, refreshDeviceFacts } from "@nightshift/engine";
import { HARNESS_BIN, type SettingsStore } from "@nightshift/engine/settings";

const FACTS_EVERY_MS = 10 * 60_000;

export function reportDeviceFacts(deps: {
	db: Database;
	document: DeviceDocument;
	deviceId: string;
	name: string;
	settings: Pick<SettingsStore, "current">;
}): Timer {
	const { db, document, deviceId, name, settings } = deps;
	const refresh = () => {
		refreshDeviceFacts({
			db,
			document,
			deviceId,
			name,
			harnesses: () => {
				const s = settings.current();
				return Object.fromEntries([
					...s.harnesses.map((name) => [
						name,
						findProgram(s[HARNESS_BIN[name]]),
					]),
					...s.customAgents.map((a) => [
						`acp:${a.slug}` as const,
						findProgram(a.command),
					]),
				]);
			},
			programs: () => pathPrograms(),
		}).catch((error) => {
			console.error("This computer's facts were not updated:", error);
		});
	};
	refresh();
	const timer = setInterval(refresh, FACTS_EVERY_MS);
	timer.unref();
	return timer;
}

import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import type { Access } from "../../access";
import type { RunLog } from "../../log";
import {
	createHeldStartTicker,
	HELD_START_TICK_MS,
	type HeldStartTicker,
} from "./adapters/in/held-start-ticker";
import { drizzleHeldStartLog } from "./adapters/out/drizzle-held-start-log";
import { cancelHeldStart } from "./application/cancel-held-start";
import { holdStart } from "./application/hold-start";
import { listHeldStarts } from "./application/list-held-starts";
import type { HoldPlace, RunStarts, StartHours } from "./application/ports";
import { releaseHeldStarts } from "./application/release-held-starts";
import { startHeldNow } from "./application/start-held-now";

export type HeldStartsDeps = {
	db: Database;
	log: Pick<RunLog, "append">;
	openSpace: Access["openSpace"];
	hours: StartHours;
	runs: RunStarts;
	place: HoldPlace;
	now(): number;
};

export type HeldStarts = {
	hold: ReturnType<typeof holdStart>;
	list: ReturnType<typeof listHeldStarts>;
	startNow: ReturnType<typeof startHeldNow>;
	cancel: ReturnType<typeof cancelHeldStart>;
	ticker: HeldStartTicker;
};

export function wireHeld(deps: HeldStartsDeps): HeldStarts {
	const ports = {
		...deps,
		log: drizzleHeldStartLog({ db: deps.db, log: deps.log }),
		newId: () => randomUUID(),
	};
	return {
		hold: holdStart(ports),
		list: listHeldStarts(ports),
		startNow: startHeldNow(ports),
		cancel: cancelHeldStart(ports),
		ticker: createHeldStartTicker({
			tickMs: HELD_START_TICK_MS,
			release: releaseHeldStarts(ports),
		}),
	};
}

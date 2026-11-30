import type { Delivery } from "../../../deliveries";
import type { GateTracker } from "../domain/gate-tracker";
import type { WaitTracker } from "../domain/wait-tracker";
import type { CloseNotice } from "./close-notice";
import type { DeliveryLog, RunEvents, SpaceList } from "./ports";
import type { TellPeople } from "./tell-people";

export type CatchUpNoticesPorts = {
	spaces: SpaceList;
	gates: Pick<GateTracker, "baseline" | "isOpen" | "open">;
	waits: Pick<WaitTracker, "track">;
	deliveries: Pick<DeliveryLog, "liveOfKind">;
	events: Pick<RunEvents, "run">;
	tell(notice: TellPeople): Promise<void>;
	close(notice: CloseNotice): Promise<void>;
};

export const catchUpNotices =
	(ports: CatchUpNoticesPorts) => async (): Promise<void> => {
		await ports.gates.baseline(await ports.spaces.all());
		const closed = new Map<string, string>();
		for (const row of await ports.deliveries.liveOfKind("gate-opened")) {
			if (!ports.gates.isOpen(row.spaceId, row.key))
				closed.set(row.key, row.spaceId);
		}
		for (const [key, spaceId] of closed) await ports.close({ spaceId, key });
		for (const { spaceId, key, runId, stepId } of ports.gates.open()) {
			await ports.tell({
				kind: "gate-opened",
				key,
				ids: { spaceId, runId, stepId },
				inApp: false,
			});
		}
		const told = new Map<string, Delivery>();
		for (const row of await ports.deliveries.liveOfKind("device-wait")) {
			told.set(row.key, row);
		}
		for (const [key, row] of told) {
			const run = await ports.events.run(row.spaceId, row.runId);
			if (run?.sleeping) ports.waits.track(row.spaceId, key);
			else await ports.close({ spaceId: row.spaceId, key });
		}
	};

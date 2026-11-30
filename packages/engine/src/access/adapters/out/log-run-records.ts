import { Refusal } from "@nightshift/refusal";
import type { RunLog } from "../../../log";
import type { RunRecords } from "../../application/ports";

export function logRunRecords(
	log: Pick<RunLog, "row" | "walkedHere">,
): RunRecords {
	return {
		async find(runId) {
			try {
				return await log.row(runId);
			} catch (error) {
				if (error instanceof Refusal && error.kind === "not-found") return null;
				throw error;
			}
		},
		walkedHere: (run) => log.walkedHere(run),
	};
}

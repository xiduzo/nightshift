import { lastDays } from "@nightshift/time";
import type { Actor } from "../../contract";
import {
	DAY_RANGES,
	type DayStarts,
	type SpaceSpend,
	summarizeSpend,
} from "../measures";
import type { AnswerCosts, DashboardRuns, EnergyEstimates } from "./ports";

const HELP_DAYS = Math.max(...DAY_RANGES);

export type ReadSpaceSpendPorts = {
	runs: Pick<DashboardRuns, "list">;
	answerCosts: AnswerCosts;
	energy: EnergyEstimates;
};

export const readSpaceSpend =
	(ports: ReadSpaceSpendPorts, days: DayStarts) =>
	async (
		actor: Actor,
		request: { spaceId: string; now: number; timeZone: string },
	): Promise<SpaceSpend> => {
		const { spaceId, now, timeZone } = request;
		const since = lastDays(HELP_DAYS, now, timeZone)[0];
		const [runs, help] = await Promise.all([
			ports.runs.list(actor, { spaceId }),
			ports.answerCosts.list(actor, { spaceId, since }),
		]);
		return summarizeSpend(
			runs.map((run) => ({
				...run,
				energy: ports.energy.of(run.metrics),
			})),
			{ now, timeZone, days, help },
		);
	};

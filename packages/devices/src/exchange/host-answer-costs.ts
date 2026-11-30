import { ANSWER_COSTS_MAX } from "../contract";
import type { HostExchangeDeps } from "./host-deps";
import type { HostExchange } from "./types";

export function hostAnswerCosts(
	deps: Pick<HostExchangeDeps, "engine" | "selfId">,
): Pick<HostExchange, "answerCosts"> {
	const { engine } = deps;
	const { answerCosts } = engine;
	return {
		async answerCosts(caller, input) {
			const spaces: string[] = [];
			for (const spaceId of await caller.spaces()) {
				if ((await engine.hostSpaces.hostOf(spaceId)) === null) {
					spaces.push(spaceId);
				}
			}
			const taken = await answerCosts.take(
				input.rows.filter((row) => spaces.includes(row.spaceId)),
				{ deviceId: caller.deviceId, personId: caller.personId },
			);
			const rows = await answerCosts.after({
				spaces,
				cursors: input.cursors,
				selfId: deps.selfId,
				limit: ANSWER_COSTS_MAX + 1,
			});
			return {
				taken,
				rows: rows.slice(0, ANSWER_COSTS_MAX),
				more: rows.length > ANSWER_COSTS_MAX,
			};
		},
	};
}

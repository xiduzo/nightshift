import type { SharedAnswerCosts } from "@nightshift/engine";
import {
	ANSWER_COSTS_MAX,
	answerCostsBatchSchema,
	type HostClient,
	hostAnswer,
} from "../contract";
import { pause } from "../links";

export function shareAnswerCosts(deps: {
	spaces(): Promise<string[]>;
	costs: Pick<SharedAnswerCosts, "unsent" | "sent" | "cursors" | "ingest">;
	now(): number;
	idleMs?: number;
}) {
	const { costs } = deps;
	return async (client: HostClient, signal: AbortSignal) => {
		while (!signal.aborted) {
			const spaces = await deps.spaces();
			let more = spaces.length > 0;
			while (more && !signal.aborted) {
				const rows = await costs.unsent(spaces, ANSWER_COSTS_MAX);
				const answer = hostAnswer(
					answerCostsBatchSchema,
					await client.sync.answerCosts(
						{ rows, cursors: await costs.cursors(spaces) },
						{ signal },
					),
				);
				const now = deps.now();
				await costs.ingest(answer.rows, now);
				await costs.sent(answer.taken, now);
				more =
					answer.more ||
					(rows.length === ANSWER_COSTS_MAX && answer.taken.length > 0);
			}
			await pause(deps.idleMs ?? 30_000, signal);
		}
	};
}

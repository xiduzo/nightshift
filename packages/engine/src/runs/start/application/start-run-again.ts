import type { Permissions } from "@nightshift/auth";
import type { Flow } from "@nightshift/flows";
import type { Access } from "../../../access";
import { type Actor, personOf, type StartRunInput } from "../../../contract";
import type { KeptSteps, PinnedOutput } from "../../../log";
import type { RunSummary } from "../../../read";
import { RunRefusal, WALKED_ELSEWHERE } from "../../../run-status";
import type { RunFacts } from "../../walk";
import { chainAgain, givenAgain, startsAgain } from "../domain/kept-steps";
import type { Works } from "../domain/service-devices";
import type { StepRecords } from "./ports";
import type { startRunHere } from "./start-run-here";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type StartRunAgainPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state">;
	records: StepRecords;
	here: ReturnType<typeof startRunHere>;
	rules: { works: Works; flowOf(run: { flow: string }): Flow };
};

export type StartRunAgain = { runId: string; spaceId?: string };

export const startRunAgain =
	(ports: StartRunAgainPorts) =>
	async (actor: Actor, request: StartRunAgain): Promise<RunSummary> => {
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId: request.spaceId,
			need: STARTS_RUNS,
		});
		if (!walkedHere) {
			throw new RunRefusal("walked-elsewhere", WALKED_ELSEWHERE);
		}
		const source = { run, state: await ports.facts.state(run.id) };
		const { flowName, endedAt } = startsAgain(source);
		const person = personOf(actor);
		const input: StartRunInput = {
			projectId: run.projectId,
			flowName,
			...(run.baseRef !== "" ? { baseRef: run.baseRef } : {}),
			...(person !== null ? { startedBy: person } : {}),
		};
		return ports.here({
			spaceId: run.spaceId,
			input,
			trigger: { kind: "manual" },
			again: {
				given: (flow) => givenAgain(source, flow),
				keep: async (newest) => {
					const chain = await chainAgain(source, newest, {
						flow: ports.rules.flowOf(run),
						works: ports.rules.works,
						copyStart: (step) =>
							ports.records.copyStart({
								runId: run.id,
								stepId: step.id,
								transcriptPath: step.transcriptPath,
							}),
						answerSteps: () => ports.records.answerSteps(run.id),
					});
					const kept: KeptSteps = {
						runId: run.id,
						endedAt,
						steps: Object.fromEntries(
							chain.kept.map(({ nodeId, output }): [string, PinnedOutput] => [
								nodeId,
								output,
							]),
						),
					};
					return { kept, baseRef: chain.baseRef };
				},
			},
		});
	};

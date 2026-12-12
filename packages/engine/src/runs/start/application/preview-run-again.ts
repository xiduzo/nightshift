import type { Permissions } from "@nightshift/auth";
import type { Flow } from "@nightshift/flows";
import type { Access } from "../../../access";
import { type Actor, personOf, type StartRunInput } from "../../../contract";
import type { resolveInputs } from "../../../graph";
import type { Projects } from "../../../projects";
import { RunRefusal, WALKED_ELSEWHERE } from "../../../run-status";
import type { RunFacts } from "../../walk";
import { chainAgain, givenAgain, startsAgain } from "../domain/kept-steps";
import type { Works } from "../domain/service-devices";
import type { RunPlanner, StepRecords } from "./ports";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type PreviewRunAgainPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state">;
	projects: Pick<Projects, "find">;
	planner: Pick<RunPlanner, "plan">;
	records: StepRecords;
	newRunId(): string;
	rules: {
		works: Works;
		flowOf(run: { flow: string }): Flow;
		resolveInputs: typeof resolveInputs;
	};
};

export type PreviewRunAgain = { runId: string; spaceId?: string };

export type RunAgainPreview = {
	kept: number;
	resumesAt: string[];
	why: string;
};

export const previewRunAgain =
	(ports: PreviewRunAgainPorts) =>
	async (actor: Actor, request: PreviewRunAgain): Promise<RunAgainPreview> => {
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId: request.spaceId,
			need: STARTS_RUNS,
		});
		if (!walkedHere) {
			throw new RunRefusal("walked-elsewhere", WALKED_ELSEWHERE);
		}
		const source = { run, state: await ports.facts.state(run.id) };
		const { flowName } = startsAgain(source);
		const person = personOf(actor);
		const start: StartRunInput = {
			projectId: run.projectId,
			flowName,
			...(run.baseRef !== "" ? { baseRef: run.baseRef } : {}),
			...(person !== null ? { startedBy: person } : {}),
		};
		const { flow } = await ports.planner.plan({
			start,
			project: await ports.projects.find(run.projectId),
			runId: ports.newRunId(),
			scheduled: false,
			byPerson: true,
		});
		const inputs = ports.rules.resolveInputs(
			flow.inputs ?? [],
			givenAgain(source, flow),
			{ what: "The flow", jsonText: "strict" },
		);
		const chain = await chainAgain(
			source,
			{ flow, inputs },
			{
				flow: ports.rules.flowOf(run),
				works: ports.rules.works,
				copyStart: (step) =>
					ports.records.copyStart({
						runId: run.id,
						stepId: step.id,
						transcriptPath: step.transcriptPath,
					}),
				answerSteps: () => ports.records.answerSteps(run.id),
			},
		);
		const label = (nodeId: string) =>
			flow.nodes.find((node) => node.id === nodeId)?.label ?? nodeId;
		return {
			kept: chain.kept.length,
			resumesAt: chain.resumesAt.map(label),
			why: chain.why,
		};
	};

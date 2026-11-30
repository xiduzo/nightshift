import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import { type Actor, personOf, type StartRunInput } from "../../../contract";
import type { Projects } from "../../../projects";
import type { RunSummary } from "../../../read";
import type { wireWalk } from "../../walk";
import { placeOf } from "../domain/start-place";
import { refuseTestStart } from "../domain/test-run";
import type { SpaceKeeper } from "./ports";
import type { startRunHere } from "./start-run-here";
import type { startRunOnHost } from "./start-run-on-host";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type StartRunPorts = {
	openSpace: Access["openSpace"];
	projects: Pick<Projects, "find">;
	keeper: Pick<SpaceKeeper, "hostedElsewhere" | "reachable">;
	facts: Pick<ReturnType<typeof wireWalk>["facts"], "walkerId">;
	here: ReturnType<typeof startRunHere>;
	onHost: ReturnType<typeof startRunOnHost>;
};

export type StartRun = StartRunInput & { spaceId: string };

export const startRun =
	(ports: StartRunPorts) =>
	async (actor: Actor, request: StartRun): Promise<RunSummary> => {
		const { spaceId, ...given } = request;
		await ports.openSpace(actor, { spaceId, need: STARTS_RUNS });
		const project = await ports.projects.find(given.projectId, spaceId);
		const person = personOf(actor);
		const input: StartRunInput =
			person === null ? given : { ...given, startedBy: person };
		const trigger = { kind: "manual" } as const;
		refuseTestStart(input, trigger);
		const byHost =
			(await ports.keeper.hostedElsewhere(project.spaceId)) &&
			(await ports.keeper.reachable(project.spaceId));
		const at = placeOf(input, byHost ? await ports.facts.walkerId() : null);
		if (at.walker === "host") {
			return ports.onHost({
				spaceId: project.spaceId,
				input: { ...input, startedFrom: at.startedFrom },
			});
		}
		const placed =
			at.deviceId === undefined ? input : { ...input, deviceId: at.deviceId };
		return ports.here({ spaceId: project.spaceId, input: placed, trigger });
	};

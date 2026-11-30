import { Refusal } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import type { PersonalMerge as HostAnswer } from "../../../contract";
import type { Link } from "../../../links";
import type { MergeRow, MergeTarget } from "../domain/membership-rows";
import {
	type MergeHeld,
	mergeHeld,
	movedLate,
	notDoneHeld,
} from "../domain/words";
import type { MergeDeps, MergeReady } from "./merge-steps";
import type { MembershipRecord } from "./ports";

const REFUSED_FOR_MS = 60 * 60_000;

type Steps = {
	checks(started: MergeRow): Promise<MergeReady | MergeHeld>;
	ask(
		link: Link,
		from: string,
		joined: readonly string[],
		dryRun: boolean,
	): Promise<HostAnswer>;
	targetsOf(answer: HostAnswer, to: string): Record<string, MergeTarget>;
	changed(
		from: string,
		projectMap: Record<string, MergeTarget>,
	): Promise<boolean>;
	runsOf(spaceId: string): Promise<{ notDone: number }>;
};

export function lateProjects(
	deps: MergeDeps & { record: MembershipRecord },
	steps: Steps,
) {
	const { engine } = deps;
	const now = deps.now ?? timeNow;
	const rows = deps.record.merges;

	async function say(row: MergeRow): Promise<void> {
		if (!row.late) return;
		const home = await deps.hostLinks.home();
		const name = home?.hostId === row.hostId ? home.name : "your home Host";
		for (const { projectId } of Object.values(row.late.projectMap)) {
			await engine.flows.note(projectId, `movedLate:${row.fromSpace}`, {
				kind: "project-moved",
				message: movedLate(name),
			});
		}
	}

	const waits = new Map<string, number>();

	async function moveOf(row: MergeRow): Promise<MergeRow | null> {
		const { fromSpace: from, toSpace: to } = row;
		if (to === null || now() < (waits.get(from) ?? 0)) return null;
		if ((await engine.projects.ofSpace(from)).length === 0) return null;
		if (await deps.personalSpaces.exists(from)) return null;
		if ((await engine.hostSpaces.keeper(from)) !== null) return null;
		if ((await deps.personalSpaces.personalId(deps.ownerId)) !== to)
			return null;
		if ((await deps.hostLinks.home())?.hostId !== row.hostId) return null;
		const checked = await steps.checks(row);
		if (checked.held !== null || checked.to !== to) return null;
		const answer = await steps
			.ask(checked.link, from, [], false)
			.catch((error: unknown) => {
				if (error instanceof Refusal && error.kind !== "unavailable") {
					if (!waits.has(from)) {
						console.warn(
							`[devices] Projects of ${from} stay on this computer: ${error.message}`,
						);
					}
					waits.set(from, now() + REFUSED_FOR_MS);
				}
				throw error;
			});
		if (answer.spaceId !== to) return null;
		const projectMap = steps.targetsOf(answer, to);
		const { personMap } = answer;
		try {
			const backup = await deps.databaseCopy.copy(
				deps.dataDir,
				now(),
				"late-projects",
			);
			await engine.moveProjects({
				from,
				plan: async () => {
					const { notDone } = await steps.runsOf(from);
					if (notDone > 0) throw notDoneHeld(notDone).refusal;
					if (await steps.changed(from, projectMap))
						throw mergeHeld("changed").refusal;
					return {
						projects: projectMap,
						personMap,
						renumber: true,
						empties: true,
					};
				},
				statements: () => rows.late(from, { projectMap, personMap }),
			});
			console.warn(
				`[devices] Projects that stayed on this computer moved to its home Host: ${Object.keys(projectMap).join(", ")}. The copy of the database: ${backup}`,
			);
		} catch (error) {
			waits.set(from, Number.POSITIVE_INFINITY);
			throw error;
		}
		return rows.latest();
	}

	return { say, moveOf };
}

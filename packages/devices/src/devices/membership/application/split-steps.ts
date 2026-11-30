import type {
	Engine,
	FlowDocuments,
	PeerProjects,
	RowBatch,
	SpaceDocuments,
} from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import type { SplitResult, SplitState } from "../../../contract";
import type { HostSpaces } from "../../../links";
import type { PausedSchedule, SplitRow } from "../domain/membership-rows";
import { NOT_DONE, SPLIT_WORDS } from "../domain/words";
import type {
	DatabaseCopy,
	EngineKernel,
	Ids,
	MembershipRecord,
	PersonalSpaces,
} from "./ports";

export type SplitDeps = {
	engine: Pick<Engine, "space" | "moveProjects"> & {
		flows: Pick<Engine["flows"], "merge" | "schedules">;
		hostSpaces: Pick<HostSpaces, "hostOf" | "keeper" | "named">;
		projects: Pick<PeerProjects, "ofSpace">;
	};
	spaces: Pick<SpaceDocuments, "open">;
	flows: Pick<FlowDocuments, "open">;
	personalSpaces: PersonalSpaces;
	databaseCopy: DatabaseCopy;
	ids: Ids;
	engineKernel: EngineKernel;
	self: { id: string; name: string };
	ownerId: string;
	dataDir: string;
	now?: () => number;
};

type Left = {
	from: string;
	hostId: string;
	hostName: string;
	hostPersonId: string;
};

export function splitSteps(deps: SplitDeps & { record: MembershipRecord }) {
	const { engine, self } = deps;
	const now = deps.now ?? timeNow;
	const rows = deps.record.splits;
	const merges = deps.record.merges;

	async function left(): Promise<Left | null> {
		const from = await deps.personalSpaces.personalId(deps.ownerId);
		if (from === null) return null;
		const keeper = await engine.hostSpaces.keeper(from);
		if (keeper === null) return null;
		const { hostId, link } = keeper;
		if (link && link.revokedAt === null) return null;
		const merged = await merges.latest();
		const mergedAs =
			merged?.toSpace === from ? merged.personMap[deps.ownerId] : undefined;
		return {
			from,
			hostId,
			hostName: link?.name ?? "your old Host",
			hostPersonId: link?.personId ?? mergedAs ?? deps.ownerId,
		};
	}

	async function noRunsNotDone(spaceId: string): Promise<void> {
		const runs = await engine
			.space(spaceId, deps.engineKernel.nightShift)
			.listRuns({ statuses: [...NOT_DONE] });
		const here = runs.filter((r) => r.walker.id === self.id).length;
		if (here > 0) throw new Refusal("conflict", SPLIT_WORDS.notDone(here));
	}

	async function projectsHere(from: string): Promise<string[]> {
		return (await engine.projects.ofSpace(from))
			.filter((p) => p.clone || p.walked || !p.folder)
			.map((p) => p.id);
	}

	async function waitingFlows(): Promise<Record<string, string>> {
		const merge = await merges.latest();
		if (merge?.state !== "moved") return {};
		return Object.fromEntries(
			Object.entries((merge.late ?? merge).projectMap)
				.filter(([source, target]) => source !== target.projectId)
				.map(([source, target]) => [source, target.projectId]),
		);
	}

	async function schedulesOf(projectIds: readonly string[]) {
		const found: (PausedSchedule & { on: boolean })[] = [];
		for (const projectId of projectIds) {
			const read = await engine.flows
				.schedules(projectId, { validate: false })
				.catch((error: unknown) => {
					if (error instanceof Refusal && error.kind === "not-found") {
						return { schedules: [] };
					}
					throw error;
				});
			for (const { id, enabled } of read.schedules) {
				found.push({ projectId, scheduleId: id, on: enabled });
			}
		}
		return found;
	}

	async function resume(row: SplitRow): Promise<SplitResult> {
		const { fromSpace: from, toSpace: to } = row;
		let state: SplitState = row.state;
		let projects = row.projects;
		let runs = row.runs;
		let unpinned = row.unpinned;
		let waiting = row.waiting;

		if (state === "planned") {
			let paused: PausedSchedule[] = [];
			const flows = await waitingFlows();
			const moved = await engine.moveProjects({
				from,
				plan: async () => {
					await noRunsNotDone(from);
					const ids = await projectsHere(from);
					const found = await schedulesOf(ids);
					unpinned = found.filter((s) => s.on).length;
					paused = found.map(({ projectId, scheduleId }) => ({
						projectId,
						scheduleId,
					}));
					return {
						projects: Object.fromEntries(
							ids.map((id) => [id, { spaceId: to, projectId: id }]),
						),
						personMap: { [row.hostPersonId]: row.personId },
						ownRunsOnly: true,
					};
				},
				statements: async (done) =>
					[
						...((await deps.personalSpaces.splitBatch({
							personId: row.personId,
							from,
							to,
							hostName: row.hostName,
						})) as unknown as readonly unknown[]),
						engine.hostSpaces.named(from, `Personal on ${row.hostName}`),
						...(merges.abandon() as unknown as readonly unknown[]),
						...(rows.moved(to, {
							projects: done.projects,
							runs: done.runIds.length,
							unpinned,
							paused,
							waiting: flows,
						}) as unknown as readonly unknown[]),
					] as unknown as RowBatch,
			});
			projects = moved.projects;
			runs = moved.runIds.length;
			waiting = flows;
			state = "moved";
		}

		if (state === "moved") {
			for (const [source, target] of Object.entries(waiting)) {
				await engine.flows.merge(source, target, {
					persons: {},
					apart: to.slice(0, 8),
				});
			}
			await deps.spaces.open(to);
			await rows.done(to);
			state = "done";
		}
		return {
			state,
			spaceId: to,
			projects: projects.length,
			runs,
			unpinned,
			backup: row.backup,
		};
	}

	async function splitOff(
		started: SplitRow | null,
	): Promise<SplitResult | null> {
		if (started) return resume(started);
		const leaving = await left();
		if (!leaving) return null;
		await noRunsNotDone(leaving.from);
		const backup = await deps.databaseCopy.copy(
			deps.dataDir,
			now(),
			"leaving-host",
		);
		const row = await rows.plan({
			toSpace: deps.ids.spaceId(),
			fromSpace: leaving.from,
			hostId: leaving.hostId,
			hostName: leaving.hostName,
			personId: deps.ownerId,
			hostPersonId: leaving.hostPersonId,
			backup,
		});
		return resume(row);
	}

	return {
		splitOff,

		async forget(row: SplitRow): Promise<void> {
			await rows.forget(row.toSpace);
			console.warn(
				`[devices] The split of ${row.fromSpace} into ${row.toSpace} is forgotten: its Host gave access back. The copy of the database: ${row.backup}`,
			);
		},

		async check(): Promise<string | null> {
			const from = await deps.personalSpaces.personalId(deps.ownerId);
			if (from === null || (await engine.hostSpaces.hostOf(from)) === null) {
				return null;
			}
			await noRunsNotDone(from);
			return from;
		},

		async of(fromSpace: string): Promise<SplitResult | null> {
			const row = await rows.of(fromSpace);
			return row
				? {
						state: row.state,
						spaceId: row.toSpace,
						projects: row.projects.length,
						runs: row.runs,
						unpinned: row.unpinned,
						backup: row.backup,
					}
				: null;
		},
	};
}

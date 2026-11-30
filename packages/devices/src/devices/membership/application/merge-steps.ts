import type {
	Engine,
	FlowDocuments,
	PeerProjects,
	RowBatch,
} from "@nightshift/engine";
import type { Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import {
	type PersonalMerge as HostAnswer,
	hostAnswer,
	type MergePending,
	type MergePreview,
	type MergeProjectView,
	type MergeResult,
	type MergeState,
	personalMergeSchema,
} from "../../../contract";
import type { RunHistoryExchange } from "../../../exchange";
import type { DeviceLinks, HostLinks, HostSpaces, Link } from "../../../links";
import type { MergeRow, MergeTarget } from "../domain/membership-rows";
import {
	MERGE_WORDS,
	type MergeHeld,
	mergeHeld,
	NOT_DONE,
	notDoneHeld,
} from "../domain/words";
import { lateProjects } from "./late-projects";
import type {
	DatabaseCopy,
	EngineKernel,
	MembershipRecord,
	PairedDevices,
	PersonalSpaces,
	Wait,
} from "./ports";

const MAX_ASKS = 3;

export type MergeReady = {
	held: null;
	host: { id: string; name: string };
	link: Link;
	from: string;
	to: string;
	runs: number;
};

export type MergeDeps = {
	engine: Pick<Engine, "space" | "moveProjects" | "flows" | "forgetSpace"> & {
		exchange: Pick<RunHistoryExchange, "pushed">;
		hostSpaces: Pick<HostSpaces, "listed" | "keeper">;
		projects: Pick<PeerProjects, "ofSpace">;
	};
	links: Pick<DeviceLinks, "get">;
	hostLinks: Pick<HostLinks, "home">;
	flows: Pick<FlowDocuments, "open">;
	personalSpaces: PersonalSpaces;
	pairedDevices: PairedDevices;
	databaseCopy: DatabaseCopy;
	wait: Wait;
	engineKernel: EngineKernel;
	self: { id: string; name: string };
	ownerId: string;
	dataDir: string;
	now?: () => number;
	syncWaitMs?: number;
	pushWaitMs?: number;
	pollMs?: number;
};

export function mergeSteps(deps: MergeDeps & { record: MembershipRecord }) {
	const { engine, self } = deps;
	const now = deps.now ?? timeNow;
	const rows = deps.record.merges;
	const pollMs = deps.pollMs ?? 250;
	const held = mergeHeld;

	function online(hostId: string): Link | null {
		const link = deps.links.get(hostId);
		return link?.state().status === "online" ? link : null;
	}

	async function runsOf(spaceId: string) {
		let total = 0;
		let notDone = 0;
		for (const runs of (
			await engine.space(spaceId, deps.engineKernel.nightShift).projectRuns()
		).values()) {
			total += runs.total;
			for (const status of NOT_DONE) notDone += runs.statuses[status] ?? 0;
		}
		return { total, notDone };
	}

	async function checks(started?: MergeRow): Promise<MergeReady | MergeHeld> {
		if ((await deps.record.unfinished())?.step === "split") {
			return held("leaving");
		}
		const home = await deps.hostLinks.home();
		let host: { id: string; name: string };
		let from: string;
		let listed: { id: string; personal: boolean }[] | null = null;
		if (started) {
			host = {
				id: started.hostId,
				name: home?.hostId === started.hostId ? home.name : "",
			};
			from = started.fromSpace;
		} else {
			if (!home) return held("noHome");
			if (await deps.pairedDevices.hasPaired()) return held("isHost");
			host = { id: home.hostId, name: home.name };
			const personal = await deps.personalSpaces.personalId(deps.ownerId);
			listed = await engine.hostSpaces.listed(host.id);
			if (personal === null || listed.some((space) => space.id === personal)) {
				return held("merged");
			}
			from = personal;
		}
		const link = online(host.id);
		if (!link) return held("offline");
		listed ??= await engine.hostSpaces.listed(host.id);
		const to = listed.find((space) => space.personal);
		if (!to) return held("notListed");
		const runs = await runsOf(from);
		if (runs.notDone > 0) return notDoneHeld(runs.notDone);
		return { held: null, host, link, from, to: to.id, runs: runs.total };
	}

	async function ready(started?: MergeRow): Promise<MergeReady> {
		const checked = await checks(started);
		if (checked.held !== null) throw checked.refusal;
		return checked;
	}

	async function ask(
		link: Link,
		from: string,
		joined: readonly string[],
		dryRun: boolean,
	): Promise<HostAnswer> {
		const projects = await engine.projects.ofSpace(from);
		try {
			const answer = await link.call((client) =>
				client.sync.mergePersonal({
					personId: deps.ownerId,
					projects: projects.map((p) => ({
						id: p.id,
						name: p.name,
						remote: p.remote,
						createdAt: p.createdAt,
						removedAt: p.removedAt,
						clone: p.clone,
						folder: p.folder,
					})),
					join: [...joined],
					dryRun,
				}),
			);
			return hostAnswer(personalMergeSchema, answer);
		} catch (error) {
			if (deps.engineKernel.isHostUnreachable(error)) {
				throw new Refusal("unavailable", MERGE_WORDS.offline, {
					cause: error,
				});
			}
			throw error;
		}
	}

	function targetsOf(
		answer: HostAnswer,
		to: string,
	): Record<string, MergeTarget> {
		const shared = new Map(
			answer.elsewhere
				.filter((e) => e.joined)
				.map((e) => [e.projectId, e.spaceId]),
		);
		return Object.fromEntries(
			Object.entries(answer.projectMap).map(([source, projectId]) => [
				source,
				{ spaceId: shared.get(source) ?? to, projectId },
			]),
		);
	}

	async function changed(
		from: string,
		projectMap: Record<string, MergeTarget>,
	): Promise<boolean> {
		const here = await engine.projects.ofSpace(from);
		return (
			here.length !== Object.keys(projectMap).length ||
			here.some((p) => !Object.hasOwn(projectMap, p.id))
		);
	}

	async function pausedElsewhere(
		hostId: string,
		targets: Record<string, MergeTarget>,
		personMap: Record<string, string>,
		to: string,
	) {
		const there = personMap[deps.ownerId] ?? deps.ownerId;
		const splits = await deps.record.splits.paused();
		return (schedule: Schedule, projectId: string): Schedule => {
			const last = splits.findLast((split) =>
				split.paused.some(
					(p) => p.projectId === projectId && p.scheduleId === schedule.id,
				),
			);
			if (!last || !schedule.enabled) return schedule;
			const target = targets[projectId];
			const same =
				last.hostId === hostId &&
				last.hostPersonId === there &&
				last.fromSpace === to &&
				target?.projectId === projectId &&
				target.spaceId === to;
			if (same) return schedule;
			const { person: _person, ...rest } = schedule;
			return { ...rest, enabled: false };
		};
	}

	const late = lateProjects(deps, { checks, ask, targetsOf, changed, runsOf });

	async function schedulesOf(projectId: string, removed: boolean) {
		if (removed) return 0;
		const { schedules } = await engine.flows.schedules(projectId, {
			validate: false,
		});
		return schedules.length;
	}

	async function preview(
		input: { join?: readonly string[] } = {},
	): Promise<MergePreview> {
		const { host, link, from, to, runs } = await ready();
		const answer = await ask(link, from, input.join ?? [], true);
		const targets = targetsOf(answer, to);
		const projects = await engine.projects.ofSpace(from);
		const projectRuns = await engine
			.space(from, deps.engineKernel.nightShift)
			.projectRuns();
		const elsewhere = new Map(answer.elsewhere.map((e) => [e.projectId, e]));
		const views: MergeProjectView[] = [];
		for (const p of projects) {
			const target = targets[p.id];
			if (!target) continue;
			const shared = elsewhere.get(p.id);
			const renamed =
				target.projectId === p.id
					? {}
					: (
							await engine.flows.planMerge(
								p.id,
								target.projectId,
								answer.personMap,
							)
						).flows;
			views.push({
				id: p.id,
				name: p.name,
				remote: p.remote,
				removed: p.removedAt !== null,
				runs: projectRuns.get(p.id)?.total ?? 0,
				into: shared
					? shared.joined
						? "shared"
						: "apart"
					: target.projectId === p.id
						? "new"
						: "same-remote",
				sharedSpace: shared
					? { id: shared.spaceId, name: shared.spaceName }
					: null,
				renamedFlows: Object.entries(renamed).map(([fromName, toName]) => ({
					from: fromName,
					to: toName,
				})),
				schedules: await schedulesOf(p.id, p.removedAt !== null),
			});
		}
		return { host, projects: views, runs };
	}

	async function until(done: () => Promise<boolean>, ms: number) {
		const end = now() + ms;
		while (true) {
			if (await done()) return true;
			if (now() >= end) return false;
			await deps.wait.sleep(pollMs);
		}
	}

	async function resume(row: MergeRow): Promise<MergeResult> {
		const from = row.fromSpace;
		let state: MergeState = row.state;
		let { projectMap, personMap } =
			row.state === "moved" && row.late ? row.late : row;
		let to = row.toSpace;
		const runIds: string[] = [];

		async function map() {
			const { link, to: personal } = await ready(row);
			const answer = await ask(link, from, row.joined, false);
			if (answer.spaceId !== personal) {
				throw new Error(
					`The Host answered with the Space ${answer.spaceId}, not ${personal}.`,
				);
			}
			to = answer.spaceId;
			projectMap = targetsOf(answer, to);
			personMap = answer.personMap;
			await rows.mapped(from, { toSpace: to, projectMap, personMap });
			state = "mapped";
		}

		async function move(to: string) {
			const targets = projectMap;
			const moved = await engine.moveProjects({
				from,
				plan: async () => {
					const { notDone } = await runsOf(from);
					if (notDone > 0) throw notDoneHeld(notDone).refusal;
					if (await changed(from, targets)) throw held("changed").refusal;
					return {
						projects: targets,
						personMap,
						renumber: true,
						empties: true,
						schedule: await pausedElsewhere(row.hostId, targets, personMap, to),
					};
				},
				statements: async () =>
					[
						...((await deps.personalSpaces.adoptBatch({
							personId: row.personId,
							from,
							to,
						})) as unknown as readonly unknown[]),
						...(rows.moved(from) as unknown as readonly unknown[]),
					] as unknown as RowBatch,
			});
			runIds.push(...moved.runIds);
			state = "moved";
		}

		if (state === "planned") await map();
		for (let asks = 1; state === "mapped"; asks++) {
			if (await changed(from, projectMap)) await map();
			if (to === null) throw new Error("A mapped merge has no Space to go to.");
			try {
				await move(to);
			} catch (error) {
				if (asks >= MAX_ASKS || !(await changed(from, projectMap))) throw error;
			}
		}

		if (state === "moved") {
			await finishMoved(row.hostId, from, projectMap, personMap);
			await late.say(row);
			if (await pushed(row.hostId, projectMap)) {
				await rows.pushed(from);
				state = "pushed";
			}
		}
		const projects = Object.keys(projectMap).length;
		return { state, projects, runs: runIds.length, backup: row.backup };
	}

	async function cleanUp(from: string): Promise<boolean> {
		if (await deps.personalSpaces.exists(from)) return false;
		return engine.forgetSpace(from);
	}

	async function finishMoved(
		hostId: string,
		from: string,
		projectMap: Record<string, MergeTarget>,
		personMap: Record<string, string>,
	) {
		await cleanUp(from);

		const pairs = Object.entries(projectMap).filter(
			([source, target]) => source !== target.projectId,
		);
		if (pairs.length === 0) return;
		const link = online(hostId);
		if (!link) throw held("offline").refusal;
		for (const [source, target] of pairs) {
			const destination = await deps.flows.open(target.projectId);
			const synced = await link.inStep(
				[destination.current.name, destination.history.name],
				{ timeoutMs: deps.syncWaitMs ?? 30_000 },
			);
			if (!synced) {
				throw new Refusal(
					"unavailable",
					"The flows of your projects are still on their way from your home Host. Night Shift merges them when they are here.",
				);
			}
			await engine.flows.merge(source, target.projectId, {
				persons: personMap,
			});
		}
	}

	async function pushed(
		hostId: string,
		projectMap: Record<string, MergeTarget>,
	): Promise<boolean> {
		const spaces = [
			...new Set(Object.values(projectMap).map((t) => t.spaceId)),
		];
		return until(
			() => engine.exchange.pushed(hostId, spaces, self.id),
			deps.pushWaitMs ?? 20_000,
		);
	}

	return {
		checks,
		preview,
		resume,

		async start(input: { join?: readonly string[] }): Promise<MergeResult> {
			const { host, from } = await ready();
			const backup = await deps.databaseCopy.copy(deps.dataDir, now());
			const row = await rows.plan({
				fromSpace: from,
				hostId: host.id,
				personId: deps.ownerId,
				joined: input.join ?? [],
				backup,
			});
			return resume(row);
		},

		async pending(started: MergeRow | null): Promise<MergePending> {
			if (started) {
				const link = deps.links.get(started.hostId);
				return {
					pending: true,
					state: started.state,
					hostName: (await deps.hostLinks.home())?.name ?? null,
					blocked:
						link?.state().status === "online" ? null : MERGE_WORDS.offline,
				};
			}
			const checked = await checks();
			if (
				checked.held === "noHome" ||
				checked.held === "isHost" ||
				checked.held === "merged"
			) {
				return { pending: false, state: null, hostName: null, blocked: null };
			}
			return {
				pending: true,
				state: null,
				hostName: (await deps.hostLinks.home())?.name ?? null,
				blocked: checked.held === null ? null : checked.refusal.message,
			};
		},

		async moveLate(): Promise<void> {
			for (const row of await rows.done()) {
				const moved = await late.moveOf(row);
				if (moved) await resume(moved);
			}
		},

		async cleanUpDone(): Promise<void> {
			const latest = await rows.latest();
			if (latest?.state === "pushed") await cleanUp(latest.fromSpace);
		},
	};
}

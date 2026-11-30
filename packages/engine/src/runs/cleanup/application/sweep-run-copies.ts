import { KEPT_WORK_DAYS, keptWorkFate } from "../domain/kept-work";
import { keepsWork } from "../domain/run-files";
import {
	cleanupTime,
	hasLeftovers,
	RUN_COPY_DAYS,
	type RunCopyState,
	type WorktreeRemoved,
	whyLeave,
	workToKeep,
} from "../domain/safety";
import type {
	CleanupGround,
	CleanupProjects,
	CleanupRuns,
	RemovalLog,
	RunBranches,
} from "./ports";

export type SweepRunCopiesPorts = {
	branches: RunBranches;
	projects: CleanupProjects;
	runs: Pick<CleanupRuns, "listRuns" | "runStatus" | "flowUnread" | "isActive">;
	ground: CleanupGround;
	removalLog: RemovalLog;
};

export type SweepResult = {
	removed: string[];
	expired: string[];
	left: number;
};

type EndedRun = Awaited<ReturnType<CleanupRuns["listRuns"]>>[number];

type Removed = Pick<
	WorktreeRemoved,
	"worktreePath" | "branches" | "kept" | "expired"
>;

const shortIdOf = (runId: string) => runId.slice(0, 8);

export const sweepRunCopies =
	(ports: SweepRunCopiesPorts) => async (): Promise<SweepResult> => {
		const { branches, runs, ground } = ports;

		async function keeps(runId: string): Promise<boolean> {
			const status = await runs.runStatus(runId);
			return (
				runs.isActive(runId) ||
				(status !== null && (await keepsWork(runId, status, runs)))
			);
		}

		async function record(
			projectId: string,
			runId: string,
			removed: Removed,
		): Promise<void> {
			await ports.removalLog.removed({
				projectId,
				runId,
				...removed,
			});
		}

		async function removeCopy(
			repoPath: string,
			state: RunCopyState,
		): Promise<string | null> {
			if (state.exists) {
				await branches.removeWorktree(repoPath, state.worktreePath, {
					force: (state.changes ?? 0) > 0,
				});
				return state.worktreePath;
			}
			if (state.registered) {
				await branches.prune(repoPath);
				return state.worktreePath;
			}
			return null;
		}

		async function removeRun(
			repoPath: string,
			projectId: string,
			runId: string,
			state: RunCopyState,
		): Promise<boolean> {
			const shortId = shortIdOf(runId);
			const refs = branches.keptRefs(shortId);
			const keep = workToKeep(state);
			const kept: string[] = [];
			const deleted: string[] = [];
			let worktreePath: string | null = null;
			try {
				if (await keeps(runId)) return false;
				if (keep.copy && state.head) {
					const commit =
						(state.changes ?? 0) > 0
							? await branches.commitChanges(
									state.worktreePath,
									`Night Shift kept the changes run ${shortId} did not commit`,
								)
							: state.head.commit;
					await branches.keep(repoPath, refs.copy, commit);
					kept.push(refs.copy);
				}
				for (const branch of keep.branches) {
					await branches.keep(
						repoPath,
						refs.branch(branch.name),
						branch.commit,
					);
					kept.push(refs.branch(branch.name));
				}
				if (kept.length > 0) keptNow.add(shortId);
				worktreePath = await removeCopy(repoPath, state);
				for (const branch of state.branches) {
					await branches.deleteBranch(repoPath, branch.name);
					deleted.push(branch.name);
				}
				return true;
			} finally {
				if (worktreePath !== null || deleted.length > 0 || kept.length > 0) {
					await record(projectId, runId, {
						worktreePath,
						branches: deleted,
						...(kept.length > 0 ? { kept } : {}),
					});
				}
			}
		}

		async function expire(
			project: { id: string; repoPath: string },
			projectRuns: readonly EndedRun[],
			result: SweepResult,
		): Promise<void> {
			const kept = await branches.listKept(project.repoPath);
			if (kept.size === 0) return;
			const byShortId = new Map(
				projectRuns.map((run) => [shortIdOf(run.id), run]),
			);
			const now = ground.now();
			const keptAt = new Map<string, { runId: string; at: number }>();
			for (const removal of await ports.removalLog.removals(project.id)) {
				if (removal.kept) {
					keptAt.set(shortIdOf(removal.runId), {
						runId: removal.runId,
						at: removal.at,
					});
				}
			}
			for (const [shortId, refs] of kept) {
				const run = byShortId.get(shortId);
				const runId = run?.id ?? keptAt.get(shortId)?.runId;
				if (runId === undefined) continue;
				const facts = {
					endedAt: run ? (run.endedAt ?? run.createdAt) : null,
					keptAt: keptNow.has(shortId)
						? now
						: (keptAt.get(shortId)?.at ?? null),
					now,
				};
				if (keptWorkFate({ ...facts, open: false }) === "keep") continue;
				const open = await keeps(runId);
				if (keptWorkFate({ ...facts, open }) === "keep") continue;
				const expired: string[] = [];
				try {
					for (const { ref, commit } of refs) {
						await branches.deleteRef(project.repoPath, ref);
						expired.push(ref);
						console.log(
							`[cleanup] freed the kept work of run ${shortId}: ${ref} at ${commit}`,
						);
					}
					result.expired.push(runId);
				} catch (error) {
					console.warn(
						`[cleanup] kept the work of run ${runId}:`,
						error instanceof Error ? error.message : error,
					);
				} finally {
					if (expired.length > 0) {
						await record(project.id, runId, {
							worktreePath: null,
							branches: [],
							expired,
						});
					}
				}
			}
		}

		const result: SweepResult = { removed: [], expired: [], left: 0 };
		const keptNow = new Set<string>();
		if (!ground.settings().cleanUpRuns) return result;
		for (const project of await ports.projects.list()) {
			try {
				const projectRuns = await runs.listRuns(project.spaceId, project.id);
				const now = ground.now();
				const due: EndedRun[] = [];
				for (const run of projectRuns) {
					if (cleanupTime(run, RUN_COPY_DAYS) > now) continue;
					if (runs.isActive(run.id)) continue;
					if (!(await keepsWork(run.id, run.status, runs))) due.push(run);
				}
				const states =
					due.length > 0
						? await branches.inspect(
								project.repoPath,
								due.map((run) => ({
									shortId: shortIdOf(run.id),
									baseRef: run.baseRef,
								})),
							)
						: new Map<string, RunCopyState>();
				for (const run of due) {
					const state = states.get(shortIdOf(run.id));
					if (!state || !hasLeftovers(state)) continue;
					if (whyLeave(state) !== null) {
						result.left++;
						continue;
					}
					try {
						if (await removeRun(project.repoPath, project.id, run.id, state)) {
							result.removed.push(run.id);
						} else {
							result.left++;
						}
					} catch (error) {
						result.left++;
						console.warn(
							`[cleanup] left the copy or branches of run ${run.id}:`,
							error instanceof Error ? error.message : error,
						);
					}
				}
				await expire(project, projectRuns, result);
			} catch (error) {
				console.warn(
					`[cleanup] skipped project ${project.id}:`,
					error instanceof Error ? error.message : error,
				);
			}
		}
		const freed = result.expired.length;
		if (freed > 0) {
			console.log(
				`[cleanup] freed the kept work of ${freed} run${freed === 1 ? "" : "s"} (${KEPT_WORK_DAYS} days after each ended or was kept)`,
			);
		}
		return result;
	};

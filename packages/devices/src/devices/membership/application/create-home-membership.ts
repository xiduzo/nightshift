import { FAILURE_MESSAGE, Refusal } from "@nightshift/refusal";
import { now as timeNow } from "@nightshift/time";
import type {
	LeaveResult,
	MergePending,
	MergePreview,
	MergeResult,
	SplitResult,
} from "../../../contract";
import type {
	DeviceKeyStore,
	DeviceLinks,
	HostLinks,
	HostRole,
	JoinProgress,
	Link,
} from "../../../links";
import { LEAVE_WORDS, MERGE_WORDS, mergeHeld } from "../domain/words";
import { type MergeDeps, mergeSteps } from "./merge-steps";
import type { Batches, DeviceCopiesPort, MembershipRecord } from "./ports";
import { type SplitDeps, splitSteps } from "./split-steps";

const LISTED_WAIT_MS = 30_000;

const KEY_WAIT_MS = 5_000;

export type HomeMembershipDeps = MergeDeps &
	SplitDeps & {
		record: MembershipRecord;
		batches: Batches;
		links: Pick<DeviceLinks, "get" | "add">;
		hostLinks: Pick<HostLinks, "home" | "get" | "list" | "revoked">;
		keys: Pick<DeviceKeyStore, "delete">;
		copies: DeviceCopiesPort;
		isNotPaired(error: unknown, hostId: string): boolean;
		listedWaitMs?: number;
		keyWaitMs?: number;
	};

export type HomeMembership = ReturnType<typeof createHomeMembership>;

export function createHomeMembership(deps: HomeMembershipDeps) {
	const record = deps.record;

	const merges = mergeSteps({ ...deps, record });
	const splits = splitSteps({ ...deps, record });

	let queued = 0;
	let last: Promise<unknown> = Promise.resolve();

	function exclusive<T>(
		work: () => Promise<T>,
		whenBusy: "refuse" | "wait",
	): Promise<T> {
		if (queued > 0 && whenBusy === "refuse") {
			return Promise.reject(new Refusal("conflict", MERGE_WORDS.busy));
		}
		queued++;
		const task = last
			.catch(() => {})
			.then(work)
			.finally(() => {
				queued--;
			});
		last = task;
		return task;
	}

	async function forgetSplit(): Promise<void> {
		const started = await record.unfinished();
		if (started?.step !== "split" || started.row.state !== "planned") return;
		const link = await deps.hostLinks.get(started.row.hostId);
		if (link?.revokedAt !== null || link.role !== "home") return;
		if (link.personId !== started.row.hostPersonId) return;
		await splits.forget(started.row);
	}

	async function settle(): Promise<SplitResult | null> {
		await forgetSplit();
		const started = await record.unfinished();
		const split = await splits.splitOff(
			started?.step === "split" ? started.row : null,
		);
		if (split) return split;
		if (started?.step === "merge") {
			const link = await deps.hostLinks.get(started.row.hostId);
			if (!link || link.revokedAt !== null) {
				await deps.batches.run(record.merges.abandon());
			}
		}
		return null;
	}

	async function dropKey(hostId: string): Promise<boolean> {
		const dropped = attempted("the key of a Host stays", async () => {
			const link = await deps.hostLinks.get(hostId);
			if (link?.revokedAt === null) return;
			await deps.keys.delete(hostId);
		});
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<boolean>((resolve) => {
			timer = setTimeout(() => resolve(false), deps.keyWaitMs ?? KEY_WAIT_MS);
		});
		return Promise.race([dropped, late]).finally(() => clearTimeout(timer));
	}

	function dropCopies(): Promise<boolean> {
		return attempted("the copies of other Devices stay", () =>
			deps.copies.keep([]),
		);
	}

	function merge(
		input: { join?: readonly string[] } = {},
	): Promise<MergeResult> {
		return exclusive(async () => {
			await settle().catch((error) => {
				if (!(error instanceof Refusal)) throw error;
				throw mergeHeld("leaving").refusal;
			});
			const started = await record.unfinished();
			if (started?.step === "merge") return merges.resume(started.row);
			return merges.start(input);
		}, "refuse");
	}

	return {
		async pending(): Promise<MergePending> {
			const started = await record.unfinished();
			return merges.pending(started?.step === "merge" ? started.row : null);
		},

		preview(input: { join?: readonly string[] } = {}): Promise<MergePreview> {
			return merges.preview(input);
		},

		merge,

		async *joined(
			hostId: string,
			signal?: AbortSignal,
		): AsyncGenerator<JoinProgress> {
			await attempted("the leave of a Host goes on", () =>
				exclusive(settle, "wait"),
			);
			const end = timeNow() + (deps.listedWaitMs ?? LISTED_WAIT_MS);
			while (timeNow() < end && !signal?.aborted) {
				const link = deps.links.get(hostId);
				const listed = await deps.engine.hostSpaces.listed(hostId);
				if (
					link?.state().status === "online" &&
					listed.some((space) => space.personal)
				) {
					break;
				}
				await deps.wait.sleep(200);
			}
			const checked = await merges.checks();
			if (checked.held === "merged") return;
			if (checked.held !== null) {
				yield { kind: "merge-skipped", reason: checked.refusal.message };
				return;
			}
			try {
				const preview = await merges.preview();
				yield { kind: "merge-preview", preview };
				const result = await merge();
				yield { kind: "merged", result };
			} catch (error) {
				if (!(error instanceof Refusal)) {
					console.error("[devices] the merge on join failed:", error);
				}
				yield {
					kind: "merge-skipped",
					reason: error instanceof Refusal ? error.message : FAILURE_MESSAGE,
				};
			}
		},

		leave(): Promise<LeaveResult> {
			return exclusive(async () => {
				const link = await deps.hostLinks.home();
				if (!link) throw new Refusal("conflict", LEAVE_WORDS.noHome);
				const from = await splits.check();

				const told = await tell(deps.links.get(link.hostId), deps.isNotPaired);
				await deps.hostLinks.revoked(link.hostId);
				await attempted("the link of a Host goes on", async () => {
					const left = await deps.hostLinks.get(link.hostId);
					if (left) await deps.links.add(left);
				});
				await dropCopies();

				let waiting: string | null = null;
				let failed: { error: unknown } | null = null;
				try {
					await settle();
				} catch (error) {
					if (error instanceof Refusal) waiting = error.message;
					else failed = { error };
				}
				const keyKept = !(await dropKey(link.hostId));
				if (failed) throw failed.error;
				return {
					host: { id: link.hostId, name: link.name },
					told,
					split: from === null ? null : await splits.of(from),
					waiting,
					keyKept,
				};
			}, "wait");
		},

		async beforeJoin(): Promise<void> {
			await attempted("the leave of a Host goes on", () =>
				exclusive(settle, "wait"),
			);
		},

		async revoked(link: { role: HostRole }): Promise<SplitResult | null> {
			if (link.role !== "home") return null;
			await dropCopies();
			return exclusive(settle, "wait");
		},

		async beforeLinks(): Promise<void> {
			await attempted("a split is not forgotten yet", forgetSplit);
			const left = (await deps.hostLinks.list()).filter(
				(link) => link.revokedAt !== null,
			);
			if (
				left.some((link) => link.role === "home") &&
				(await deps.hostLinks.home()) === null
			) {
				await dropCopies();
			}
			await Promise.all(left.map((link) => dropKey(link.hostId)));
		},

		keepFinishing(signal: AbortSignal, everyMs = 30_000): void {
			let first = true;
			const attempt = () => {
				if (queued > 0 || signal.aborted) return;
				const cleanUp = first;
				first = false;
				exclusive(async () => {
					if (cleanUp) await merges.cleanUpDone();
					await settle();
					const started = await record.unfinished();
					if (started?.step === "merge" && started.row.state === "moved") {
						await merges.resume(started.row);
					}
					if (!started) await merges.moveLate();
				}, "wait").catch((error) => {
					if (!(error instanceof Refusal)) {
						console.error("[devices] Personal did not finish its move:", error);
					}
				});
			};
			const now = setTimeout(attempt, 0);
			const timer = setInterval(attempt, everyMs);
			now.unref?.();
			timer.unref?.();
			signal.addEventListener(
				"abort",
				() => {
					clearTimeout(now);
					clearInterval(timer);
				},
				{ once: true },
			);
		},
	};
}

async function attempted(
	failure: string,
	work: () => Promise<unknown>,
): Promise<boolean> {
	try {
		await work();
		return true;
	} catch (error) {
		console.error(`[devices] ${failure}:`, error);
		return false;
	}
}

async function tell(
	link: Link | undefined,
	isNotPaired: HomeMembershipDeps["isNotPaired"],
): Promise<boolean> {
	if (!link) return false;
	try {
		await link.call((client) => client.link.leave());
		return true;
	} catch (error) {
		return isNotPaired(error, link.hostId);
	}
}

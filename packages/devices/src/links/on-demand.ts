import type { SyncedDocuments } from "@nightshift/engine";
import type { HostClient } from "../contract";
import type { Link } from "./link";

const CATCH_UP_MS = 30_000;
const CATCH_UP_BATCH = 4;
const SETTLE_MS = 3_000;
const RELIST_AFTER_MS = 50;

type PeerLink = Pick<Link, "check" | "inStep" | "state">;

export function shareOnDemand(deps: {
	documents: Pick<SyncedDocuments, "shareOnDemand" | "documentOf">;
	hostOf(spaceId: string): Promise<string | null>;
	link(hostId: string): PeerLink | undefined;
}): void {
	const hostOf = async (name: string): Promise<string | null> => {
		const of = await deps.documents.documentOf(name);
		if (of === null || !("spaceId" in of)) return null;
		return deps.hostOf(of.spaceId);
	};
	const linkOf = async (name: string): Promise<PeerLink | null> => {
		const hostId = await hostOf(name);
		return hostId === null ? null : (deps.link(hostId) ?? null);
	};
	const relists = new Set<string>();
	let relisting: ReturnType<typeof setTimeout> | null = null;
	const relist = (hostId: string) => {
		relists.add(hostId);
		if (relisting) return;
		relisting = setTimeout(() => {
			relisting = null;
			const due = [...relists];
			relists.clear();
			for (const each of due) deps.link(each)?.check();
		}, RELIST_AFTER_MS);
		relisting.unref?.();
	};
	deps.documents.shareOnDemand({
		changed(name) {
			hostOf(name)
				.then((hostId) => hostId !== null && relist(hostId))
				.catch((error: unknown) => {
					console.error(`${name} was not shared with the Host:`, error);
				});
		},
		async unsent(name) {
			const link = await linkOf(name);
			return link !== null && !(await link.inStep([name], { timeoutMs: 0 }));
		},
		async settle(name) {
			const link = await linkOf(name);
			if (link === null || link.state().status !== "online") return;
			await link.inStep([name], { timeoutMs: SETTLE_MS });
		},
	});
}

type Held = {
	name: string;
	held: Awaited<ReturnType<SyncedDocuments["hold"]>>;
};

export function catchUpOnDemand(deps: {
	documents: Pick<SyncedDocuments, "onDemandOf" | "hold">;
	spaces(): Promise<readonly string[]>;
	link: Pick<Link, "inStep" | "epoch">;
}): (client: HostClient, signal: AbortSignal) => Promise<void> {
	let caughtUp: string | null = null;

	async function holdOrSkip(name: string): Promise<Held | null> {
		try {
			return { name, held: await deps.documents.hold(name) };
		} catch (error: unknown) {
			console.error(`${name} was not shared with the Host:`, error);
			return null;
		}
	}

	async function inStep(
		names: readonly string[],
		options: { timeoutMs: number; signal: AbortSignal },
	): Promise<boolean> {
		return deps.link.inStep(names, options).catch(() => false);
	}

	async function catchUp(
		names: readonly string[],
		signal: AbortSignal,
	): Promise<boolean> {
		const held = (await Promise.all(names.map(holdOrSkip))).filter(
			(each): each is Held => each !== null,
		);
		if (held.length === 0) return names.length === 0;
		const all = await inStep(
			held.map((each) => each.name),
			{ timeoutMs: CATCH_UP_MS, signal },
		);
		let whole = held.length === names.length && !signal.aborted;
		for (const { name, held: document } of held) {
			const inStepNow =
				all ||
				(!signal.aborted && (await inStep([name], { timeoutMs: 0, signal })));
			if (!inStepNow) whole = false;
			document.release(
				inStepNow || signal.aborted ? { soon: true } : { unsent: true },
			);
		}
		return whole;
	}

	return async (_client, signal) => {
		const spaces = await deps.spaces();
		const epoch = deps.link.epoch();
		const key = epoch === null ? null : `${epoch} ${[...spaces].sort().join()}`;
		if (key === null || key !== caughtUp) {
			const names = (
				await Promise.all(spaces.map((id) => deps.documents.onDemandOf(id)))
			).flat();
			let whole = true;
			for (
				let at = 0;
				at < names.length && !signal.aborted;
				at += CATCH_UP_BATCH
			) {
				if (!(await catchUp(names.slice(at, at + CATCH_UP_BATCH), signal)))
					whole = false;
			}
			caughtUp = whole && !signal.aborted ? key : null;
		}
		await new Promise<void>((resolve) => {
			if (signal.aborted) resolve();
			else signal.addEventListener("abort", () => resolve(), { once: true });
		});
	};
}

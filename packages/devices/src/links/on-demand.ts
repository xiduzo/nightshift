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
	link: Pick<Link, "inStep">;
}): (client: HostClient, signal: AbortSignal) => Promise<void> {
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

	async function catchUp(names: readonly string[], signal: AbortSignal) {
		const held = (await Promise.all(names.map(holdOrSkip))).filter(
			(each): each is Held => each !== null,
		);
		const all = await inStep(
			held.map((each) => each.name),
			{ timeoutMs: CATCH_UP_MS, signal },
		);
		for (const { name, held: document } of held) {
			const sent =
				all ||
				signal.aborted ||
				(await inStep([name], { timeoutMs: 0, signal }));
			document.release(sent ? { soon: true } : { unsent: true });
		}
	}

	return async (_client, signal) => {
		const spaces = await deps.spaces();
		const names = (
			await Promise.all(spaces.map((id) => deps.documents.onDemandOf(id)))
		).flat();
		for (let at = 0; at < names.length && !signal.aborted; at += CATCH_UP_BATCH)
			await catchUp(names.slice(at, at + CATCH_UP_BATCH), signal);
		await new Promise<void>((resolve) => {
			if (signal.aborted) resolve();
			else signal.addEventListener("abort", () => resolve(), { once: true });
		});
	};
}

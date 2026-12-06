import type { SyncedDocuments } from "@nightshift/engine";
import type { HostClient } from "../contract";
import type { Link } from "./link";

const CATCH_UP_MS = 30_000;

type LinkOf = (name: string) => Promise<Pick<Link, "check" | "inStep"> | null>;

export function shareOnDemand(deps: {
	documents: Pick<SyncedDocuments, "shareOnDemand" | "documentOf">;
	hostOf(spaceId: string): Promise<string | null>;
	link(hostId: string): Pick<Link, "check" | "inStep"> | undefined;
}): void {
	const linkOf: LinkOf = async (name) => {
		const of = await deps.documents.documentOf(name);
		if (of === null || !("spaceId" in of)) return null;
		const hostId = await deps.hostOf(of.spaceId);
		return hostId === null ? null : (deps.link(hostId) ?? null);
	};
	deps.documents.shareOnDemand({
		changed(name) {
			linkOf(name)
				.then((link) => link?.check())
				.catch((error: unknown) => {
					console.error(`${name} was not shared with the Host:`, error);
				});
		},
		async unsent(name) {
			const link = await linkOf(name);
			return link !== null && !(await link.inStep([name], { timeoutMs: 0 }));
		},
	});
}

export function catchUpOnDemand(deps: {
	documents: Pick<SyncedDocuments, "onDemandOf" | "hold">;
	spaces(): Promise<readonly string[]>;
	link: Pick<Link, "inStep">;
	done(): boolean;
	finished(): void;
}): (client: HostClient, signal: AbortSignal) => Promise<void> {
	return async (_client, signal) => {
		if (!deps.done()) {
			for (const spaceId of await deps.spaces()) {
				for (const name of await deps.documents.onDemandOf(spaceId)) {
					if (signal.aborted) return;
					const held = await deps.documents.hold(name);
					try {
						await deps.link.inStep([name], { timeoutMs: CATCH_UP_MS, signal });
					} finally {
						held.release({ soon: true });
					}
				}
			}
			deps.finished();
		}
		await new Promise<void>((resolve) => {
			if (signal.aborted) resolve();
			else signal.addEventListener("abort", () => resolve(), { once: true });
		});
	};
}

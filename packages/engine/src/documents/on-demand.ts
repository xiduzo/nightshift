import type { PersistedDocument } from "./ydoc";

export const ON_DEMAND_IDLE_MS = 5 * 60_000;

export type Release = (options?: { soon?: boolean; unsent?: boolean }) => void;

export type HeldDocument = {
	readonly document: PersistedDocument;
	release: Release;
};

export type OnDemandPeer = {
	changed(name: string): void;
	unsent(name: string): Promise<boolean>;
	settle(name: string): Promise<void>;
};

type Entry = {
	document: PersistedDocument;
	holds: number;
	uses: number;
	changedHere: boolean;
	timer: ReturnType<typeof setTimeout> | null;
	settled: Promise<void>;
};

export type OnDemandDocuments = {
	opened(document: PersistedDocument, origin: unknown): void;
	used(name: string): void;
	hold(name: string): Release;
	isOpen(name: string): boolean;
	generation(name: string): number;
	closing(name: string): Promise<void> | undefined;
	closed(): Promise<void>;
	settled(name: string): Promise<void>;
	share(peer: OnDemandPeer): void;
	forget(name: string): void;
	stop(): void;
};

export function onDemandDocuments(options: {
	idleMs: number;
	drop(name: string): void;
}): OnDemandDocuments {
	const entries = new Map<string, Entry>();
	const closings = new Map<string, Promise<void>>();
	const generations = new Map<string, number>();
	const next = (name: string) =>
		generations.set(name, (generations.get(name) ?? 0) + 1);
	let peer: OnDemandPeer | null = null;

	function arm(name: string, entry: Entry, after = options.idleMs) {
		if (entry.timer) clearTimeout(entry.timer);
		entry.timer = null;
		if (entry.holds > 0) return;
		entry.timer = setTimeout(() => {
			void idle(name, entry).catch((error: unknown) => {
				console.error(`${name} was not closed:`, error);
				if (entries.get(name) === entry) arm(name, entry);
			});
		}, after);
		entry.timer.unref?.();
	}

	async function idle(name: string, entry: Entry) {
		entry.timer = null;
		const uses = entry.uses;
		const keep =
			entry.changedHere && peer !== null && (await peer.unsent(name));
		if (entries.get(name) !== entry || entry.holds > 0) return;
		if (keep || entry.uses !== uses) {
			arm(name, entry);
			return;
		}
		entries.delete(name);
		options.drop(name);
		const closed = entry.document.close().finally(() => {
			if (closings.get(name) === closed) closings.delete(name);
		});
		closings.set(name, closed);
		await closed;
		peer?.changed(name);
	}

	async function settle(name: string) {
		try {
			await peer?.settle(name);
		} catch (error: unknown) {
			console.error(`${name} did not get in step with its peer:`, error);
		}
	}

	return {
		opened(document, origin) {
			const entry: Entry = {
				document,
				holds: 0,
				uses: 0,
				changedHere: false,
				timer: null,
				settled: settle(document.name),
			};
			document.doc.on("update", (_update: Uint8Array, by: unknown) => {
				next(document.name);
				if (by === origin) entry.changedHere = true;
			});
			next(document.name);
			entries.set(document.name, entry);
			arm(document.name, entry);
			peer?.changed(document.name);
		},
		used(name) {
			const entry = entries.get(name);
			if (!entry) return;
			entry.uses += 1;
			arm(name, entry);
		},
		hold(name) {
			const entry = entries.get(name);
			if (!entry) return () => {};
			entry.holds += 1;
			entry.uses += 1;
			arm(name, entry);
			const alone = entry.uses;
			let held = true;
			return ({ soon = false, unsent = false } = {}) => {
				if (!held) return;
				held = false;
				entry.holds -= 1;
				if (unsent) entry.changedHere = true;
				const quiet = soon && entry.uses === alone;
				entry.uses += 1;
				arm(name, entry, quiet ? 0 : options.idleMs);
			};
		},
		isOpen: (name) => entries.has(name),
		generation: (name) => generations.get(name) ?? 0,
		closing: (name) => closings.get(name),
		closed: async () => {
			await Promise.allSettled(closings.values());
		},
		settled: (name) => entries.get(name)?.settled ?? Promise.resolve(),
		share(shared) {
			peer = shared;
		},
		forget(name) {
			const entry = entries.get(name);
			if (entry?.timer) clearTimeout(entry.timer);
			entries.delete(name);
		},
		stop() {
			for (const entry of entries.values()) {
				if (entry.timer) clearTimeout(entry.timer);
			}
			entries.clear();
		},
	};
}

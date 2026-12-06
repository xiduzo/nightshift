import * as Y from "yjs";
import type { ServedDocuments } from "../devices/host";
import type { OpenDocumentChannel, SyncedDocument } from "../links";

type DocumentChannel = ReturnType<OpenDocumentChannel>;

export type MemoryNetwork = {
	up(): boolean;
	watch(changed: () => void): () => void;
};

const PEER = "memory";
const UPGRADE = "https://memory.invalid/sync";

export function memoryDocuments(
	served: ServedDocuments,
	network: MemoryNetwork,
): OpenDocumentChannel {
	const keptDocs = new Map<string, Promise<Y.Doc>>();

	function keptDoc(name: string, kept: NonNullable<ServedDocuments["kept"]>) {
		let loaded = keptDocs.get(name);
		if (!loaded) {
			loaded = (async () => {
				const doc = new Y.Doc();
				const state = await kept.fetch(name);
				if (state) Y.applyUpdate(doc, state);
				let stored = Promise.resolve();
				doc.on("update", () => {
					stored = stored.then(() =>
						kept.store(name, Y.encodeStateAsUpdate(doc)),
					);
				});
				return doc;
			})();
			keptDocs.set(name, loaded);
		}
		return loaded;
	}

	async function hostDoc(
		name: string,
	): Promise<{ doc: Y.Doc; release(): void } | null> {
		const owned = await served.hold(name);
		if (owned) return owned;
		const { kept } = served;
		if (kept && (await kept.has(name))) {
			return { doc: await keptDoc(name, kept), release: () => {} };
		}
		return null;
	}

	return (to) => {
		const connections = new Map<string, Connection>();
		const unwatch = network.watch(() => {
			for (const connected of connections.values()) connected.network();
		});

		async function connect(document: SyncedDocument): Promise<Connection> {
			const connected = connection(document.doc, network);
			connections.set(document.name, connected);
			const host = await hostDoc(document.name);
			if (host) connected.held(host.release);
			const granted =
				host !== null &&
				(await served.authorize({
					documentName: document.name,
					token: to.key,
					peer: PEER,
					request: new Request(UPGRADE),
				}));
			const access = typeof granted === "object" ? granted.access : granted;
			if (host && access) connected.open(host.doc, access === "write");
			return connected;
		}

		const channel: DocumentChannel = {
			sync(documents) {
				const docs = new Map(documents.map(({ name, doc }) => [name, doc]));
				for (const [name, connected] of connections) {
					if (docs.get(name) === connected.doc) continue;
					connected.close();
					connections.delete(name);
				}
				for (const document of documents) {
					if (!connections.has(document.name)) void connect(document);
				}
			},
			inStep(names) {
				if (!network.up()) return false;
				return names.every((name) => connections.get(name)?.inStep() === true);
			},
			close() {
				unwatch();
				for (const connected of connections.values()) connected.close();
				connections.clear();
			},
		};
		return channel;
	};
}

type Connection = {
	readonly doc: Y.Doc;
	held(release: () => void): void;
	open(host: Y.Doc, writes: boolean): void;
	network(): void;
	inStep(): boolean;
	close(): void;
};

function connection(doc: Y.Doc, network: MemoryNetwork): Connection {
	let host: Y.Doc | null = null;
	let writes = false;
	let closed = false;
	let off: (() => void) | null = null;
	let release = () => {};
	const self = {};

	function start(to: Y.Doc) {
		if (off) return;
		const toHost = (update: Uint8Array, origin: unknown) => {
			if (origin !== self && writes) Y.applyUpdate(to, update, self);
		};
		const toDevice = (update: Uint8Array, origin: unknown) => {
			if (origin !== self) Y.applyUpdate(doc, update, self);
		};
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(to), self);
		if (writes) Y.applyUpdate(to, Y.encodeStateAsUpdate(doc), self);
		doc.on("update", toHost);
		to.on("update", toDevice);
		off = () => {
			doc.off("update", toHost);
			to.off("update", toDevice);
		};
	}

	function stop() {
		off?.();
		off = null;
	}

	return {
		doc,
		held(next) {
			if (closed) next();
			else release = next;
		},
		open(to, write) {
			if (closed) return;
			host = to;
			writes = write;
			if (network.up()) start(to);
		},
		network() {
			if (!host || closed) return;
			if (network.up()) start(host);
			else stop();
		},
		inStep() {
			if (!host || !off) return false;
			return Y.snapshotContainsUpdate(
				Y.snapshot(host),
				Y.encodeStateAsUpdate(doc),
			);
		},
		close() {
			closed = true;
			stop();
			release();
		},
	};
}

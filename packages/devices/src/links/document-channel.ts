import {
	HocuspocusProvider,
	HocuspocusProviderWebsocket,
} from "@hocuspocus/provider";
import type * as Y from "yjs";
import { documentToken } from "../contract";
import { pinnedWebSocket } from "../reach";

export type SyncedDocument = { name: string; doc: Y.Doc };

export type DocumentChannel = {
	sync(documents: readonly SyncedDocument[]): void;
	inStep(names: readonly string[]): boolean;
	close(): void;
};

export type OpenDocumentChannel = (to: {
	address: string;
	key: string;
	certificate: string | null;
	closed(): void;
}) => DocumentChannel;

export const hocuspocusChannel: OpenDocumentChannel = (to) => {
	let socket: HocuspocusProviderWebsocket | null = null;
	const providers = new Map<string, HocuspocusProvider>();

	function socketTo(): HocuspocusProviderWebsocket {
		if (socket) return socket;
		const url = new URL("/sync", to.address);
		url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
		if (url.hostname === "localhost") url.hostname = "127.0.0.1";
		socket = new HocuspocusProviderWebsocket({
			url: url.toString(),
			WebSocketPolyfill: pinnedWebSocket(to.certificate),
		});
		return socket;
	}

	return {
		sync(documents) {
			const docs = new Map(documents.map(({ name, doc }) => [name, doc]));
			for (const [name, provider] of providers) {
				if (docs.get(name) === provider.document) continue;
				provider.destroy();
				providers.delete(name);
			}
			for (const { name, doc } of documents) {
				if (providers.has(name)) continue;
				const provider = new HocuspocusProvider({
					websocketProvider: socketTo(),
					name,
					document: doc,
					token: documentToken(to.key),
					onClose: to.closed,
				});
				provider.attach();
				providers.set(name, provider);
			}
		},
		inStep(names) {
			return names.every((name) => {
				const provider = providers.get(name);
				return provider?.isSynced === true && !provider.hasUnsyncedChanges;
			});
		},
		close() {
			for (const provider of providers.values()) provider.destroy();
			providers.clear();
			socket?.destroy();
			socket = null;
		},
	};
};

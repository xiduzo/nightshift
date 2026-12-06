import { Hocuspocus } from "@hocuspocus/server";
import type { ServedDocuments } from "@nightshift/devices";
import type { Server, ServerWebSocket, WebSocketHandler } from "bun";
import * as Y from "yjs";

export type Sync = {
	rebind(options: ServedDocuments): void;
	upgrade(request: Request, server: Server<SocketData>): Response | undefined;
	websocket: WebSocketHandler<SocketData>;
	hocuspocus: Hocuspocus;
	disconnect(match: (context: Record<string, unknown>) => boolean): void;
	close(): Promise<void>;
};

type ClientConnection = ReturnType<Hocuspocus["handleConnection"]>;

export type SocketData = {
	request: Request;
	peer: string | null;
	connection?: ClientConnection;
};

const BRIDGE = Symbol("sync-bridge");

export type KeptSync = { nightshiftSync?: Sync };

export type SyncSlot = {
	keep(
		name: "nightshiftSync",
		make: () => Sync,
		close: (sync: Sync) => unknown,
	): Promise<Sync>;
};

export async function keepSync(
	slots: SyncSlot,
	options: ServedDocuments,
): Promise<Sync> {
	const sync = await slots.keep(
		"nightshiftSync",
		() => createSync(options),
		(kept) => kept.close(),
	);
	sync.rebind(options);
	return sync;
}

export function createSync(first: ServedDocuments): Sync {
	const unbind = new Map<string, () => void>();
	let options = first;
	const isKept = async (name: string) => {
		const { kept } = options;
		return (
			(await options.document(name)) === null &&
			kept !== undefined &&
			(await kept.has(name))
		);
	};

	const hocuspocus = new Hocuspocus({
		quiet: true,
		async onAuthenticate({
			documentName,
			token,
			request,
			context,
			connectionConfig,
		}) {
			const peer = (context as { peer?: string | null }).peer ?? null;
			const known =
				(await options.document(documentName)) !== null ||
				(await isKept(documentName));
			const granted =
				known &&
				(await options.authorize({ documentName, token, peer, request }));
			const access = typeof granted === "object" ? granted.access : granted;
			if (!access) throw new Error("Not allowed.");
			connectionConfig.readOnly = access === "read";
			return typeof granted === "object" ? granted.context : undefined;
		},
		async onLoadDocument({ documentName, document }) {
			const { kept } = options;
			const held = await options.hold(documentName);
			if (!held && kept && (await isKept(documentName))) {
				const state = await kept.fetch(documentName);
				if (state) Y.applyUpdate(document, state);
				return;
			}
			if (!held) throw new Error(`No document ${documentName} here.`);
			const owned = held.doc;
			Y.applyUpdate(document, Y.encodeStateAsUpdate(owned), BRIDGE);
			const toOwner = (update: Uint8Array, origin: unknown) => {
				if (origin !== BRIDGE) Y.applyUpdate(owned, update, BRIDGE);
			};
			const toClients = (update: Uint8Array, origin: unknown) => {
				if (origin !== BRIDGE) Y.applyUpdate(document, update, BRIDGE);
			};
			document.on("update", toOwner);
			owned.on("update", toClients);
			unbind.get(documentName)?.();
			unbind.set(documentName, () => {
				document.off("update", toOwner);
				owned.off("update", toClients);
				held.release();
			});
		},
		async onStoreDocument({ documentName, document }) {
			const { kept } = options;
			if (kept && (await isKept(documentName))) {
				await kept.store(documentName, Y.encodeStateAsUpdate(document));
			}
		},
		async afterUnloadDocument({ documentName }) {
			unbind.get(documentName)?.();
			unbind.delete(documentName);
		},
	});

	return {
		hocuspocus,
		rebind(next) {
			options = next;
		},
		upgrade(request, server) {
			const peer = server.requestIP(request)?.address ?? null;
			const copy = new Request(request.url, { headers: request.headers });
			if (server.upgrade(request, { data: { request: copy, peer } })) return;
			return new Response("Expected a WebSocket.", { status: 426 });
		},
		websocket: {
			open(ws: ServerWebSocket<SocketData>) {
				ws.data.connection = hocuspocus.handleConnection(ws, ws.data.request, {
					peer: ws.data.peer,
				});
			},
			message(ws, message) {
				ws.data.connection?.handleMessage(
					typeof message === "string"
						? new TextEncoder().encode(message)
						: new Uint8Array(message),
				);
			},
			close(ws, code, reason) {
				ws.data.connection?.handleClose({ code, reason });
			},
			pong(ws) {
				ws.data.connection?.touch();
			},
		},
		disconnect(match) {
			for (const document of hocuspocus.documents.values()) {
				for (const connection of document.getConnections()) {
					const context = (connection.context ?? {}) as Record<string, unknown>;
					if (match(context))
						connection.webSocket.close(4403, "Access removed.");
				}
			}
		},
		async close() {
			hocuspocus.closeConnections();
			for (const off of unbind.values()) off();
			unbind.clear();
		},
	};
}

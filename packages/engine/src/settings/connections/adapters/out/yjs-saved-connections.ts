import { type DeviceDocument, mapView } from "../../../../documents";
import type { SavedConnections } from "../../application/ports";
import { readConnections } from "../../domain/saved-connection";

export function yjsSavedConnections(
	document: Pick<DeviceDocument, "connections" | "revision" | "change">,
): SavedConnections {
	const read = mapView(document, document.connections, () =>
		readConnections(document.connections.entries()),
	);
	return {
		read,
		write: (name, entry) =>
			document.change(() => {
				document.connections.set(name, entry);
			}),
		remove: (name) =>
			document.change(() => {
				document.connections.delete(name);
			}),
	};
}

import { type DeviceDocument, mapView } from "../../../../documents";
import type { SavedCliTools } from "../../application/ports";
import { readCliTools } from "../../domain/cli-tool";

export function yjsSavedCliTools(
	document: Pick<DeviceDocument, "cliTools" | "revision" | "change">,
): SavedCliTools {
	const read = mapView(document, document.cliTools, () =>
		readCliTools(document.cliTools.entries()),
	);
	return {
		read,
		write: (name, entry) =>
			document.change(() => {
				document.cliTools.set(name, entry);
			}),
		remove: (name) =>
			document.change(() => {
				document.cliTools.delete(name);
			}),
	};
}

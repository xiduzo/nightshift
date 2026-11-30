import { type DeviceDocument, mapView } from "../../../../documents";
import type { SavedProfiles } from "../../application/ports";
import { readProfiles } from "../../domain/profile-entries";

export function yjsSavedProfiles(
	document: Pick<DeviceDocument, "profiles" | "revision" | "change">,
): SavedProfiles {
	const read = mapView(document, document.profiles, () =>
		readProfiles(document.profiles.entries()),
	);
	return {
		read,
		write: (id, entry) =>
			document.change(() => {
				document.profiles.set(id, entry);
			}),
		remove: (id) =>
			document.change(() => {
				document.profiles.delete(id);
			}),
	};
}

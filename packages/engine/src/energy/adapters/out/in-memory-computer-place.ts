import type { ComputerPlace } from "../../application/ports";
import type { Place } from "../../domain/cleaner-hours";

export function inMemoryComputerPlace(place: Place): ComputerPlace {
	return { here: () => place };
}

import { stat } from "node:fs/promises";
import type { Workplaces } from "../../application/ports";

export function fsWorkplaces(): Workplaces {
	return {
		async there(path) {
			const found = await stat(path).catch(() => null);
			return found?.isDirectory() ?? false;
		},
	};
}

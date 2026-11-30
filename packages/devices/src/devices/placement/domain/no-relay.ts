import type { WorkRelay } from "../../../contract";

export const UNREACHABLE: WorkRelay = {
	async *call() {
		yield {
			kind: "error",
			message: "This computer cannot reach the device this step is placed on.",
			offline: true,
		};
	},
	online: () => false,
};

export const NO_STARTER_RELAY: WorkRelay = {
	async *call() {
		yield {
			kind: "error",
			message:
				"Night Shift does not know who started this run. Start it again to run its steps.",
		};
	},
	online: () => true,
};

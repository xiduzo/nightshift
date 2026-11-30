import type { RunProgress } from "@nightshift/client";

export type LockScreenPort = {
	readonly available: boolean;
	readonly refusedText: string;
	allow(): Promise<boolean>;
	show(runId: string, progress: RunProgress): Promise<string>;
	update(key: string, progress: RunProgress): Promise<boolean>;
	end(key: string, progress: RunProgress): Promise<void>;
	remove(key: string): Promise<void>;
};

export const NO_LOCK_SCREEN: LockScreenPort = {
	available: false,
	refusedText: "This phone cannot show a run on the lock screen.",
	allow: async () => false,
	show: async () => {
		throw new Error("No lock screen");
	},
	update: async () => false,
	end: async () => {},
	remove: async () => {},
};

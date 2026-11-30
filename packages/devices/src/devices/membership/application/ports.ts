import type { Actor, RowBatch } from "@nightshift/engine";
import type { DeviceCopies } from "@nightshift/engine/settings";
import type {
	MergeRow,
	MergeTarget,
	PausedBySplit,
	PausedSchedule,
	SplitRow,
	Unfinished,
} from "../domain/membership-rows";

export type MembershipRecord = {
	unfinished(): Promise<Unfinished | null>;
	merges: {
		latest(): Promise<MergeRow | null>;
		done(): Promise<MergeRow[]>;
		plan(input: {
			fromSpace: string;
			hostId: string;
			personId: string;
			joined: readonly string[];
			backup: string;
		}): Promise<MergeRow>;
		mapped(
			fromSpace: string,
			input: {
				toSpace: string;
				projectMap: Record<string, MergeTarget>;
				personMap: Record<string, string>;
			},
		): Promise<void>;
		moved(fromSpace: string): RowBatch;
		late(
			fromSpace: string,
			input: {
				projectMap: Record<string, MergeTarget>;
				personMap: Record<string, string>;
			},
		): RowBatch;
		abandon(): RowBatch;
		pushed(fromSpace: string): Promise<void>;
	};
	splits: {
		of(fromSpace: string): Promise<SplitRow | null>;
		plan(
			input: Omit<
				SplitRow,
				"state" | "projects" | "runs" | "unpinned" | "paused" | "waiting"
			>,
		): Promise<SplitRow>;
		forget(toSpace: string): Promise<void>;
		paused(): Promise<PausedBySplit[]>;
		moved(
			toSpace: string,
			input: {
				projects: readonly string[];
				runs: number;
				unpinned: number;
				paused: readonly PausedSchedule[];
				waiting: Readonly<Record<string, string>>;
			},
		): RowBatch;
		done(toSpace: string): Promise<void>;
	};
};

export type DatabaseCopy = {
	copy(
		dataDir: string,
		at: number,
		before?: "personal-merge" | "leaving-host" | "late-projects",
	): Promise<string>;
};

/** @filledBy auth */
export type PersonalSpaces = {
	personalId(personId: string): Promise<string | null>;
	exists(spaceId: string): Promise<boolean>;
	adoptBatch(input: {
		personId: string;
		from: string;
		to: string;
	}): Promise<RowBatch>;
	splitBatch(input: {
		personId: string;
		from: string;
		to: string;
		hostName: string;
	}): Promise<RowBatch>;
};

/** @filledBy devices/devices */
export type PairedDevices = {
	hasPaired(): Promise<boolean>;
};

/** @filledBy devices/wire */
export type Wait = {
	sleep(ms: number): Promise<void>;
};

/** @filledBy devices/wire */
export type Ids = {
	spaceId(): string;
};

/** @filledBy devices/wire */
export type Batches = {
	run(batch: RowBatch): Promise<void>;
};

/** @filledBy devices/wire */
export type EngineKernel = {
	nightShift: Actor;
	isHostUnreachable(error: unknown): boolean;
};

/** @filledBy engine/settings */
export type DeviceCopiesPort = Pick<DeviceCopies, "keep">;

import type { MemoryFlow, NodeMemory as Remembered } from "../../../memory";
import type { UsageMoment } from "../../../usage";
import type { KeptFlow, KeptValue } from "../../../variables";

/** @filledBy engine/wire */
export type SpaceProjects = {
	inSpace(projectId: string, spaceId: string): Promise<void>;
};

/** @filledBy engine/wire */
export type Names = {
	persons(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
	devices(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
};

/** @filledBy engine/variables */
export type KeptValues = {
	list(flow: KeptFlow): Promise<KeptValue[]>;
	reset(flow: KeptFlow, name: string): Promise<void>;
};

/** @filledBy engine/memory */
export type NodeMemory = {
	list(flow: MemoryFlow): Promise<Remembered[]>;
	forget(flow: MemoryFlow, node: string, scope?: string): Promise<void>;
};

/** @filledBy engine/usage */
export type FlowUsage = {
	note(moment: UsageMoment): void;
};

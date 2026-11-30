import type { UsageMoment } from "../../../usage";

/** @filledBy engine/wire */
export type Clock = () => number;

/** @filledBy engine/wire */
export type SpaceProjects = {
	inSpace(projectId: string, spaceId: string): Promise<void>;
};

/** @filledBy engine/usage */
export type FlowUsage = {
	note(moment: UsageMoment): void;
};

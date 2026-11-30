import type { ProjectFlowMap } from "@nightshift/flows";
import { createContext, useContext } from "react";

export const ProjectFlowsContext = createContext<ProjectFlowMap | undefined>(
	undefined,
);

export function useProjectFlowMap(): ProjectFlowMap | undefined {
	return useContext(ProjectFlowsContext);
}

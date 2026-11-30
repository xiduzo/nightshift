import { createContext, useContext } from "react";

export const ProjectFolderContext = createContext(true);

export function useProjectFolder(): boolean {
	return useContext(ProjectFolderContext);
}

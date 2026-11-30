import type { ProjectFacts } from "../domain/project-facts";

export type ProjectFactsReader = (folder: string) => Promise<ProjectFacts>;

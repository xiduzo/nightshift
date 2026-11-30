import { type CopyState, copiesOf, type ProjectCopy } from "../domain/copies";

export type ListProjectCopiesPorts = { state: CopyState };

export const listProjectCopies =
	(ports: ListProjectCopiesPorts) => (): ProjectCopy[] =>
		copiesOf(ports.state);

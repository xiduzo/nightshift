import type { KnowledgePort, KnowledgeUse } from "@nightshift/agents/knowledge";
import type { SessionContribution } from "@nightshift/agents/types";
import type { KeptNoteItem } from "../domain/kept-notes";

/**
 * The driven ports of knowledge/steps. `KeptNotes` has a real adapter, an
 * in-memory adapter and a contract suite in `adapters/out/`. Another
 * package fills `StepBrief` (`@filledBy`). The other parts of the
 * knowledge a step reads, the use cases take by their own types.
 */

/**
 * The notes people kept in the projects' knowledge, read as a LangGraph
 * long-term store reads (`BaseStore.search`): a namespace per scope
 * (`scopeNamespace`), a key per note. The files of `learnings/accepted/`
 * are the only place the notes are: each search reads them again. The
 * real adapter is `langgraph-kept-notes.ts`.
 */
export type KeptNotes = {
	/**
	 * The notes whose namespace is `namespacePrefix` or under it, in the
	 * order of their files and lines, at most `limit`. The prefix starts
	 * with the project's id. No kept file: none.
	 */
	search(
		namespacePrefix: string[],
		options: { limit: number },
	): Promise<KeptNoteItem[]>;
};

/**
 * What an agent is told of the knowledge, from `@nightshift/agents`.
 * @filledBy agents
 */
export type StepBrief = {
	/** `NS_KNOWLEDGE` for the folder. */
	env(folder: string): Record<string, string>;
	/**
	 * The session brief for the folder: the line that says where it is, and
	 * the knowledge tools over `tools` in the project only, which tell
	 * `onUse` of each search and read. With `learnings`, the agent may
	 * propose learnings. `notes`: the kept notes it gets before it starts.
	 */
	session(input: {
		folder: string;
		projectId: string;
		tools: KnowledgePort;
		onUse: (projectId: string, use: KnowledgeUse) => void;
		learnings: boolean;
		notes: readonly string[];
	}): SessionContribution;
};

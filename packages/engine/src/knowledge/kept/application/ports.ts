import type { FlowSources } from "@nightshift/flows";
import type { NoteUse } from "../domain/doubt";

/**
 * The driven ports of knowledge/kept. `NoteUseLog` is a database port: its
 * real adapter is in `adapters/out/`. Another slice fills a port with
 * `@filledBy`: the wire of `knowledge/learnings` passes it to `wireKept`.
 */

/**
 * Which kept notes the sessions of a project's steps got
 * (`KnowledgeNotesGiven` of the event log), newest first, at most `limit`:
 * since `since`, and of one run with `runId`. The real adapter is
 * `drizzle-note-use-log.ts`.
 */
export type NoteUseLog = {
	uses(
		projectId: string,
		options: { limit: number; since?: number; runId?: string },
	): Promise<NoteUse[]>;
};

/**
 * The files of `learnings/accepted/` and `learnings/retired/` in a
 * project's knowledge folder on this computer, by their path in the
 * folder: the learning folder of `knowledge/learnings`.
 * @filledBy engine/knowledge
 */
export type KeptFolder = {
	/** The file's text (UTF-8), or null: no such file. */
	text(projectId: string, path: string): Promise<string | null>;
	/** Adds to the end of the file, and makes the file and its folders when they are not there. */
	append(projectId: string, path: string, text: string): Promise<void>;
	/** Writes the whole file at once. */
	write(projectId: string, path: string, text: string): Promise<void>;
	/** Removes the file. No file: nothing happens. */
	remove(projectId: string, path: string): Promise<void>;
};

/**
 * The flows of a project, by name: a scope of a note must name a flow and
 * a node of them (ADR 47).
 * @filledBy engine/flows
 */
export type ScopeFlows = {
	flows(projectId: string): Promise<FlowSources>;
};

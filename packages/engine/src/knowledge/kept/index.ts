/** Kept: the notes people kept, and what a person does with one after that (ADR 48): retire it, restore it, move it to another scope. And what the apps list of them, with the doubt about each. `wireKept` binds the use cases to their ports. */

export type { NoteMoment } from "./application/list-note-moments";
export type { ScopeFlows } from "./application/ports";
export { filedNotes } from "./domain/filed";
export {
	changeTargets,
	type KeptLearning,
	type NoteFiles,
	type RetiredLearning,
	retireKept,
} from "./domain/kept";
export { scopeExists, scopeUnknown } from "./domain/scope";
export { type Kept, wireKept } from "./wire";

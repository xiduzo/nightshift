export type { KnowledgeTimes } from "./adapters/in/knowledge-timers";
export type {
	FolderChanges,
	KnowledgeDocuments,
} from "./application/ports";
export {
	createKnowledgeFolderLocks,
	type KnowledgeFolderLocks,
} from "./domain/folder-locks";
export { type KnowledgeReconciled, WATCH_FROM_FILES } from "./domain/merge";
export {
	type KnowledgeReconciler,
	type SpaceStatus,
	wireSync,
} from "./wire";

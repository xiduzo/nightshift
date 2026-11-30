export type { KnowledgeTimes } from "./adapters/in/knowledge-timers";
export type { KnowledgeDocuments } from "./application/ports";
export {
	createKnowledgeFolderLocks,
	type KnowledgeFolderLocks,
} from "./domain/folder-locks";
export type { KnowledgeReconciled } from "./domain/merge";
export {
	type KnowledgeReconciler,
	type SpaceStatus,
	wireSync,
} from "./wire";

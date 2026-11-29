/** What a step asks of the project's knowledge and what it gets: the request of an Agent session, what a Command step and a session get, and the event of one use of the knowledge: a call of its tools, or the kept notes a session got. It imports nothing of the engine. */

export { noteId } from "./note-id";
export type {
	CommandKnowledge,
	KnowledgeRequest,
	KnowledgeUseEvent,
	SessionKnowledge,
	SessionStep,
} from "./step-knowledge";

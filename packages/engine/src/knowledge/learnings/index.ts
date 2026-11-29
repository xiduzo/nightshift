/**
 * The learnings of a project's knowledge: what agents propose, what the
 * look back at runs that ended proposes (ADR 37), and what a person keeps,
 * deletes or tells. `wireLearnings` binds the use cases to their ports.
 */

export type { KeptLearning, RetiredLearning, ScopeFlows } from "../kept";
export type {
	AskLearner,
	LearningsNotifications,
} from "./application/ports";
export type {
	ProjectLearning,
	WaitingLearning,
} from "./domain/waiting";
export {
	type Learnings,
	wireLearnings,
} from "./wire";

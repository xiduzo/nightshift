/** Knowledge: the query options of a project's knowledge, Keep and Delete of a learning or of one note, what keeping a note does and where it applies, what a told link becomes, and the rules both apps follow for what waits. */

export {
	ASK_A_MEMBER,
	askWords,
	canKeep,
	type KeptNote,
	learningAsks,
	learningKey,
	type NoteAsk,
	type NoteScope,
	type RetiredNote,
	type WaitingLearning,
} from "./learnings";
export { createKnowledgeQueries } from "./queries";
export { arrangeTasks, type ReviewTask, taskLine } from "./review";
export {
	type ScopePlace,
	scopeGoneWords,
	scopeKey,
	scopeKnown,
	scopePlaces,
	scopeWords,
} from "./scope";
export {
	agentSource,
	type HowMuch,
	type HowOften,
	type LinkLook,
	type LinkPlan,
	linkPlan,
	linksIn,
	readSource,
	type ToldSource,
	toldNote,
} from "./told-links";
export { type NoteToCheck, useCheckNotes } from "./use-check-notes";
export { type SettleFailure, useSettleLearnings } from "./use-settle";

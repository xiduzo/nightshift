import { knowledgeFiles } from "./files";
import { knowledgeLearnings } from "./learnings";
import { knowledgeMap } from "./map";
import { knowledgeOverview } from "./overview";
import { knowledgeQuestions } from "./questions";
import { knowledgeSearch } from "./search";
import { knowledgeSources } from "./sources";

export const knowledge = {
	get: knowledgeOverview.get,
	review: knowledgeOverview.review,
	files: knowledgeFiles.files,
	learnings: knowledgeLearnings.learnings,
	keepLearning: knowledgeLearnings.keepLearning,
	deleteLearning: knowledgeLearnings.deleteLearning,
	settleNote: knowledgeLearnings.settleNote,
	tell: knowledgeLearnings.tell,
	trialLearnings: knowledgeLearnings.trialLearnings,
	learned: knowledgeLearnings.learned,
	keptLearnings: knowledgeLearnings.keptLearnings,
	retiredLearnings: knowledgeLearnings.retiredLearnings,
	retireNote: knowledgeLearnings.retireNote,
	restoreNote: knowledgeLearnings.restoreNote,
	keepNote: knowledgeLearnings.keepNote,
	moveNote: knowledgeLearnings.moveNote,
	saveSource: knowledgeSources.saveSource,
	removeSource: knowledgeSources.removeSource,
	syncSource: knowledgeSources.syncSource,
	search: knowledgeSearch.search,
	meaning: knowledgeSearch.meaning,
	read: knowledgeFiles.read,
	questions: knowledgeQuestions.questions,
	graph: knowledgeMap.graph,
	markNotTopic: knowledgeMap.markNotTopic,
	markQuestion: knowledgeQuestions.markQuestion,
	evaluate: knowledgeQuestions.evaluate,
	setMeaning: knowledgeSearch.setMeaning,
	setLearningMode: knowledgeLearnings.setLearningMode,
	setReader: knowledgeSources.setReader,
	look: knowledgeSources.look,
	use: knowledgeFiles.use,
};

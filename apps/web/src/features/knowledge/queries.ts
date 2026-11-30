import { createKnowledgeQueries } from "@nightshift/client";
import { orpc } from "@/shared/api";

export const knowledgeQueries = createKnowledgeQueries(orpc);

export const knowledgeMutations = {
	saveSource: orpc.knowledge.saveSource.mutationOptions,
	removeSource: orpc.knowledge.removeSource.mutationOptions,
	syncSource: orpc.knowledge.syncSource.mutationOptions,
	markQuestion: orpc.knowledge.markQuestion.mutationOptions,
	markNotTopic: orpc.knowledge.markNotTopic.mutationOptions,
	setMeaning: orpc.knowledge.setMeaning.mutationOptions,
	setLearningMode: orpc.knowledge.setLearningMode.mutationOptions,
	retireNote: orpc.knowledge.retireNote.mutationOptions,
	restoreNote: orpc.knowledge.restoreNote.mutationOptions,
	keepNote: orpc.knowledge.keepNote.mutationOptions,
	moveNote: orpc.knowledge.moveNote.mutationOptions,
	setReader: orpc.knowledge.setReader.mutationOptions,
};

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
	setLearnsFromRuns: orpc.knowledge.setLearnsFromRuns.mutationOptions,
	retireNote: orpc.knowledge.retireNote.mutationOptions,
	restoreNote: orpc.knowledge.restoreNote.mutationOptions,
	moveNote: orpc.knowledge.moveNote.mutationOptions,
	setReader: orpc.knowledge.setReader.mutationOptions,
};

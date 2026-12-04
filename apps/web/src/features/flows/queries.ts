import {
	createDashboardQueries,
	createFlowQueries,
	createKnowledgeQueries,
} from "@nightshift/client";

import { orpc } from "@/shared/api";

export const flowQueries = createFlowQueries(orpc);

export const knowledgeFolderQueries = {
	files: createKnowledgeQueries(orpc).get,
};

const dashboard = createDashboardQueries(orpc);

export const flowHealthQueries = {
	summary: dashboard.summary,
	profileEnergy: dashboard.profileEnergy,
};

export const flowMutations = {
	save: orpc.flows.save.mutationOptions,
	remove: orpc.flows.remove.mutationOptions,
	dismissNotice: orpc.flows.dismissNotice.mutationOptions,
	restore: orpc.flows.restore.mutationOptions,
	import: orpc.flows.import.mutationOptions,
	copy: orpc.flows.copy.mutationOptions,
	resetKept: orpc.flows.resetKept.mutationOptions,
	forgetMemory: orpc.flows.forgetMemory.mutationOptions,
};

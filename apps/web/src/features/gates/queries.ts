import { createGateQueries, createRunQueries } from "@nightshift/client";

import { orpc } from "@/shared/api";

export const gateQueries = createGateQueries(orpc);

export const runQueries = createRunQueries(orpc);

export const runMutations = {
	resume: orpc.runs.resume.mutationOptions,
};

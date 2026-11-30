import { createScheduleQueries } from "@nightshift/client";

import { orpc } from "@/shared/api";

export const scheduleQueries = createScheduleQueries(orpc);

export const scheduleMutations = {
	save: orpc.schedules.save.mutationOptions,
};

import { createDashboardQueries } from "@nightshift/client";

import { orpc } from "@/shared/api";

export const routeQueries = {
	flow: createDashboardQueries(orpc).flowRoutes,
};

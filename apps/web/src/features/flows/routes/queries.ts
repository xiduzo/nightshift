import { createDashboardQueries } from "@nightshift/client";

import { orpc } from "@/shared/api";

const dashboard = createDashboardQueries(orpc);

export const routeQueries = {
	flow: dashboard.flowRoutes,
	changes: dashboard.changes,
};

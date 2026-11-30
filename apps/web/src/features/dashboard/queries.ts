import { createDashboardQueries } from "@nightshift/client";

import { orpc } from "@/shared/api";

export const dashboardQueries = createDashboardQueries(orpc);

import { orpc } from "@/shared/api";

export const accountQueries = {
	status: () => orpc.account.status.queryOptions(),
	statusKey: () => orpc.account.status.key(),
};

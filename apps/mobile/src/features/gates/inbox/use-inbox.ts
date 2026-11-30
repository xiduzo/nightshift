import { createGateQueries } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";

import { useHostQueries } from "@/features/access";

export function useInbox(subscribed: boolean) {
	const queries = useHostQueries(createGateQueries);
	return useQuery({ ...queries.open(), subscribed });
}

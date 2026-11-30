import { useQuery } from "@tanstack/react-query";

import { gateQueries } from "./queries";

export function useOpenGates() {
	return useQuery(gateQueries.open());
}

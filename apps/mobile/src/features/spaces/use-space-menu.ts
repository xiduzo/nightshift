import { createSpaceQueries } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";

import { useHostQueries } from "@/features/access";
import type { HeaderItem } from "@/shared/header";
import { spaceMenu } from "./space-menu";
import { useSwitchSpace } from "./use-switch-space";

export function useSpaceMenu(): HeaderItem | null {
	const spaceQueries = useHostQueries(createSpaceQueries);
	const spaces = useQuery(spaceQueries.list());
	const switchSpace = useSwitchSpace();
	if (!spaces.data) return null;
	return spaceMenu(
		spaces.data,
		switchSpace.isPending ? switchSpace.variables.spaceId : null,
		(spaceId) => switchSpace.mutate({ spaceId }),
	);
}

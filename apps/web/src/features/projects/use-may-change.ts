import { useQuery } from "@tanstack/react-query";
import { isSpaceAdmin, spaceQueries } from "@/features/spaces";

function useActiveRole() {
	const spaces = useQuery(spaceQueries.list());
	return spaces.data?.spaces.find((space) => space.id === spaces.data?.active)
		?.role;
}

export function useMayChange(): boolean {
	const role = useActiveRole();
	return role !== undefined && role !== "viewer";
}

export function useMayMoveOrRemove(): boolean {
	return isSpaceAdmin(useActiveRole());
}

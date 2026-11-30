import type { Query, QueryClient } from "@tanstack/react-query";

function ofActiveSpace({ queryKey }: Query): boolean {
	const [path] = queryKey;
	return Array.isArray(path) && path[0] !== "gates";
}

export function spaceChanged(queryClient: QueryClient): Promise<void> {
	return queryClient.resetQueries({ predicate: ofActiveSpace });
}

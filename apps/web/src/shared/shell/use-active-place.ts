import {
	type LinkProps,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";

type Place = {
	to: LinkProps["to"];
	params?: Record<string, string>;
	fuzzy?: boolean;
};

export function useActivePlace(places: readonly Place[]): number {
	const router = useRouter();
	return useRouterState({
		select: () =>
			places.findIndex(({ fuzzy, ...place }) =>
				Boolean(router.matchRoute(place as never, { fuzzy })),
			),
	});
}

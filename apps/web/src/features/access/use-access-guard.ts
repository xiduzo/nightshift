import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import { accessRedirect } from "./access";
import { accountQueries } from "./queries";

export type AppAccess = "show" | "loading" | "away";

export function useAccessGuard(): AppAccess {
	const navigate = useNavigate();
	const status = useQuery({
		...accountQueries.status(),
		meta: { quietErrors: true },
	});
	const account = status.data;
	const to = useRouterState({
		select: (state) =>
			account ? accessRedirect(account, state.location)?.to : undefined,
	});
	const redirect = useRouterState({
		select: (state) =>
			account ? accessRedirect(account, state.location)?.redirect : undefined,
	});
	useEffect(() => {
		if (!to) return;
		void navigate({ to, search: { redirect }, replace: true });
	}, [to, redirect, navigate]);
	if (account) return to === undefined ? "show" : "away";
	return status.failureCount > 0 ? "show" : "loading";
}

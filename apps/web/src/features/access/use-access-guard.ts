import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { accessRedirect } from "./access";
import { accountQueries } from "./queries";

export type AppAccess = "show" | "loading" | "away";

export function useAccessGuard(pathname: string, href: string): AppAccess {
	const navigate = useNavigate();
	const status = useQuery({
		...accountQueries.status(),
		meta: { quietErrors: true },
	});
	const target = status.data
		? accessRedirect(status.data, { pathname, href })
		: null;
	const to = target?.to;
	const redirect = target?.redirect;
	useEffect(() => {
		if (!to) return;
		void navigate({ to, search: { redirect }, replace: true });
	}, [to, redirect, navigate]);
	if (status.data) return target === null ? "show" : "away";
	return status.failureCount > 0 ? "show" : "loading";
}

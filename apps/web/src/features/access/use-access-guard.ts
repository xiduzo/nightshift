import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { accessRedirect } from "./access";
import { accountQueries } from "./queries";

export function useAccessGuard(pathname: string, href: string): boolean {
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
	if (status.data) return target === null;
	return status.failureCount > 0;
}

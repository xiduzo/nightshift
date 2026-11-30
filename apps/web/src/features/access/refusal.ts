import type { QueryClient } from "@tanstack/react-query";

import { isSignInRequired, isTwoFactorRequired } from "@/shared/api";
import { accountQueries } from "./queries";

export function sendToAccess(client: QueryClient, error: unknown): boolean {
	if (isSignInRequired(error)) {
		const status = client.getQueryData(accountQueries.status().queryKey);
		if (status?.thisComputer) return false;
	} else if (!isTwoFactorRequired(error)) {
		return false;
	}
	void client.invalidateQueries({ queryKey: accountQueries.statusKey() });
	return true;
}

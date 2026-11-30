import { Redirect } from "expo-router";
import type { ReactNode } from "react";

import { useHost } from "./host-provider";

export function SignedInOnly({
	children,
	signedOut = <Redirect href="/connect" />,
}: {
	children: ReactNode;
	signedOut?: ReactNode;
}) {
	const { state } = useHost();
	if (state.status === "loading") return null;
	if (state.status === "signed-out") return signedOut;
	return children;
}

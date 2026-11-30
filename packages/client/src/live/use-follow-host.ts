import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { createGateQueries } from "../gates";
import type { ShownNotifications } from "./shown";
import { type HostApi, useLiveCache } from "./use-live-cache";

export type FollowHostHookOptions = {
	shown: ShownNotifications;
	enabled?: boolean;
	phone?: boolean;
};

export function useFollowHost(
	host: HostApi,
	{ shown, enabled = true, phone = false }: FollowHostHookOptions,
): void {
	const { client, orpc } = host;
	const live = useLiveCache(orpc);
	useQuery(createGateQueries(orpc).open());

	useEffect(() => {
		if (!enabled) return;
		const controller = new AbortController();
		void live.followHost({ client, shown, phone, signal: controller.signal });
		return () => controller.abort();
	}, [enabled, phone, client, shown, live]);
}

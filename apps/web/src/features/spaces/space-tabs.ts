import { spaceChanged } from "@nightshift/client";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";

export type TabChannel = Pick<
	BroadcastChannel,
	"postMessage" | "addEventListener" | "removeEventListener"
>;

const CHANNEL = "nightshift-active-space";
const CHANGED = "changed";

export function createSpaceTabs(open: () => TabChannel | null) {
	let channel: TabChannel | null | undefined;
	const tabs = () => {
		if (channel === undefined) channel = open();
		return channel;
	};
	return {
		async changed(queryClient: QueryClient): Promise<void> {
			tabs()?.postMessage(CHANGED);
			await spaceChanged(queryClient);
		},
		follow(queryClient: QueryClient): () => void {
			const channel = tabs();
			if (!channel) return () => {};
			const hear = (event: Event) => {
				if ((event as MessageEvent).data === CHANGED) {
					void spaceChanged(queryClient);
				}
			};
			channel.addEventListener("message", hear);
			return () => channel.removeEventListener("message", hear);
		},
	};
}

const spaceTabs = createSpaceTabs(() =>
	typeof BroadcastChannel === "undefined"
		? null
		: new BroadcastChannel(CHANNEL),
);

export function useSpaceChanged(): () => Promise<void> {
	const queryClient = useQueryClient();
	return useCallback(() => spaceTabs.changed(queryClient), [queryClient]);
}

export function SpaceTabs(): null {
	const queryClient = useQueryClient();
	useEffect(() => spaceTabs.follow(queryClient), [queryClient]);
	return null;
}

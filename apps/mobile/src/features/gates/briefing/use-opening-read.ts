import type { OpenGate } from "@nightshift/client";
import type { QueryObserverResult } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { type OpeningRead, readSinceOpening } from "./opening";

type Inbox = {
	isFetching: boolean;
	refetch: (options: {
		cancelRefetch: boolean;
	}) => Promise<QueryObserverResult<OpenGate[]>>;
};

export function useOpeningRead(
	inbox: Inbox,
	found: boolean,
	holds: (open: readonly OpenGate[]) => boolean,
): { opening: OpeningRead; readAgain: () => Promise<void> } {
	const [opening, setOpening] = useState<OpeningRead>(
		found ? "read" : "reading",
	);
	const atOpen = useRef({ reading: inbox.isFetching, found });
	const latest = useRef({ refetch: inbox.refetch, holds });
	latest.current = { refetch: inbox.refetch, holds };
	const alive = useRef(true);

	const start = useCallback((readingAtOpen: boolean) => {
		setOpening("reading");
		return readSinceOpening({
			readingAtOpen,
			read: () => latest.current.refetch({ cancelRefetch: false }),
			holds: (open) => latest.current.holds(open),
		}).then((done) => {
			if (alive.current) setOpening(done);
		});
	}, []);

	useEffect(() => {
		alive.current = true;
		if (!atOpen.current.found) void start(atOpen.current.reading);
		return () => {
			alive.current = false;
		};
	}, [start]);

	return { opening, readAgain: () => start(false) };
}

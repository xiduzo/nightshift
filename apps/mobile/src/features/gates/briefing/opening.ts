import type { OpenGate } from "@nightshift/client";

export type OpeningRead = "reading" | "read" | "failed";

export type GateScreenView = "briefing" | "closed" | "loading" | "failed";

type InboxRead = { data?: readonly OpenGate[] | undefined; isError: boolean };

export async function readSinceOpening({
	readingAtOpen,
	read,
	holds,
}: {
	readingAtOpen: boolean;
	read: () => Promise<InboxRead>;
	holds: (open: readonly OpenGate[]) => boolean;
}): Promise<Exclude<OpeningRead, "reading">> {
	if (readingAtOpen) {
		const joined = await read();
		if (!joined.isError && joined.data && holds(joined.data)) return "read";
	}
	const fresh = await read();
	return fresh.isError ? "failed" : "read";
}

export function gateScreenView({
	found,
	opening,
}: {
	found: boolean;
	opening: OpeningRead;
}): GateScreenView {
	if (found) return "briefing";
	if (opening === "read") return "closed";
	if (opening === "failed") return "failed";
	return "loading";
}

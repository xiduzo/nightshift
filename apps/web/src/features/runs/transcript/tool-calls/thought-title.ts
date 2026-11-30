import { formatDuration } from "@/shared/format";
import type { ThinkingItem } from "../transcript-items";

export function thoughtTitle(item: ThinkingItem): string {
	const ms = item.endedAt - item.startedAt;
	return ms < 1000 ? "Thought" : `Thought for ${formatDuration(ms)}`;
}

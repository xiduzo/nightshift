import { GlobeIcon, GlobeLockIcon } from "lucide-react";
import type { WebRequestItem } from "../transcript-items";
import { ResultCard } from "./parts";

function toneOf(status: number | null | undefined): string {
	if (status === undefined) return "text-muted-foreground";
	if (status !== null && status >= 200 && status < 300) {
		return "text-status-finished";
	}
	return "text-status-failed";
}

function sizeOf(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function WebRequestCard({ item }: { item: WebRequestItem }) {
	const answered = item.status !== undefined;
	return (
		<ResultCard
			icon={item.status === null ? GlobeLockIcon : GlobeIcon}
			kicker={item.method}
			value={<code className="font-mono break-all">{item.url}</code>}
			tone={toneOf(item.status)}
		>
			{answered ? (
				<p className="leading-relaxed break-words">
					{item.status === null
						? item.text
						: `${item.status} ${item.text}`.trim()}
					{item.bytes !== null && item.bytes !== undefined
						? ` · ${sizeOf(item.bytes)}`
						: null}
				</p>
			) : null}
		</ResultCard>
	);
}

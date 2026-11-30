import { markdownPreview } from "@nightshift/client";
import { cn } from "@nightshift/ui/lib/utils";
import { Markdown } from "@/shared/markdown";

export function ReportPreview({
	text,
	more = false,
	plain = false,
	className,
}: {
	text: string;
	more?: boolean;
	plain?: boolean;
	className?: string;
}) {
	if (plain) {
		return (
			<p
				className={cn(
					"line-clamp-3 text-xs leading-relaxed break-words whitespace-pre-line text-muted-foreground",
					className,
				)}
			>
				{markdownPreview(text, 400)}
			</p>
		);
	}
	return (
		<div className={cn("flex flex-col gap-1.5", className)}>
			<div className="max-h-56 overflow-hidden">
				<Markdown text={text} className="max-w-none text-xs" />
			</div>
			{more ? (
				<p className="text-xs text-muted-foreground">
					Open the run to read all of it.
				</p>
			) : null}
		</div>
	);
}

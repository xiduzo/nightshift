import { Button } from "@nightshift/ui/components/button";
import { ScrollArea } from "@nightshift/ui/components/scroll-area";
import { cn } from "@nightshift/ui/lib/utils";
import { type LucideIcon, XIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

export type TopicTone = "plain" | "new" | "warn";

export type RunTopic = {
	key: string;
	icon: LucideIcon;
	title: string;
	hint: string;
	count: string | null;
	tone: TopicTone;
	body: ReactNode;
};

const COUNT_TONE: Record<TopicTone, string> = {
	plain: "text-muted-foreground",
	new: "text-status-running",
	warn: "text-status-waiting",
};

export function TopicChips({
	topics,
	open,
	onOpen,
}: {
	topics: RunTopic[];
	open: string | null;
	onOpen: (key: string | null) => void;
}) {
	const id = useId();
	return (
		<nav aria-labelledby={id} className="flex flex-col gap-3">
			<h2 id={id} className="text-xs text-muted-foreground">
				In this run
			</h2>
			{topics.length > 0 ? (
				<div className="grid grid-cols-2 gap-2">
					{topics.map((topic) => {
						const active = topic.key === open;
						return (
							<Button
								key={topic.key}
								variant={active ? "secondary" : "outline"}
								aria-pressed={active}
								className={cn(
									"justify-start gap-2 font-normal",
									active ? "text-foreground" : "text-muted-foreground",
								)}
								onClick={() => onOpen(active ? null : topic.key)}
							>
								<topic.icon data-icon="inline-start" aria-hidden="true" />
								<span className="min-w-0 truncate">{topic.title}</span>
								{topic.count ? (
									<span
										className={cn(
											"ml-auto font-mono text-xs tabular-nums",
											COUNT_TONE[topic.tone],
										)}
									>
										{topic.count}
									</span>
								) : null}
							</Button>
						);
					})}
				</div>
			) : (
				<p className="text-xs text-muted-foreground">
					What this run uses and makes shows here.
				</p>
			)}
		</nav>
	);
}

export function TopicPanel({
	topic,
	onClose,
	className,
}: {
	topic: Pick<RunTopic, "title" | "hint" | "body">;
	onClose: () => void;
	className?: string;
}) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className={cn("flex min-h-0 flex-col", className)}
		>
			<div className="flex flex-col gap-1.5 px-5 pt-4">
				<div className="flex items-center gap-1">
					<h2 id={id} className="text-sm font-semibold">
						{topic.title}
					</h2>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label={`Close ${topic.title}`}
						className="ml-auto"
						onClick={onClose}
					>
						<XIcon aria-hidden="true" />
					</Button>
				</div>
				<p className="text-xs text-muted-foreground">{topic.hint}</p>
			</div>
			<ScrollArea className="min-h-0 flex-1">
				<div className="flex flex-col gap-1.5 px-5 pt-4 pb-5">{topic.body}</div>
			</ScrollArea>
		</section>
	);
}

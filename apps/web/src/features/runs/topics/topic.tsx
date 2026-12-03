import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { cn } from "@nightshift/ui/lib/utils";
import { ChevronRightIcon, type LucideIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

export type TopicTone = "plain" | "new" | "warn";

const TONE: Record<TopicTone, string> = {
	plain: "",
	new: "border-status-sleeping/40 text-status-sleeping",
	warn: "border-status-waiting/40 text-status-waiting",
};

export function Topic({
	icon: Icon,
	title,
	count,
	badge,
	summary,
	defaultOpen = true,
	children,
}: {
	icon: LucideIcon;
	title: string;
	count?: number;
	badge?: { label: string; tone: TopicTone };
	summary?: ReactNode;
	defaultOpen?: boolean;
	children?: ReactNode;
}) {
	const id = useId();
	const [open, setOpen] = useState(defaultOpen);
	const empty = children === undefined || children === null;
	const head = (
		<>
			<Icon className="size-4 text-muted-foreground" aria-hidden="true" />
			<span
				className={cn(
					"text-sm font-medium",
					open && !empty ? "text-foreground" : "text-muted-foreground",
				)}
			>
				{title}
			</span>
			{count === undefined ? null : (
				<Badge variant="secondary" className="tabular-nums">
					{count}
				</Badge>
			)}
			{badge ? (
				<Badge variant="outline" className={TONE[badge.tone]}>
					{badge.label}
				</Badge>
			) : null}
			{summary && (!open || empty) ? (
				<span className="ml-auto min-w-0 truncate text-xs font-normal text-muted-foreground">
					{summary}
				</span>
			) : null}
		</>
	);

	if (empty) {
		return (
			<section
				aria-labelledby={`${id}-title`}
				className="flex h-9 items-center gap-2 px-2"
			>
				<h2
					id={`${id}-title`}
					className="flex min-w-0 flex-1 items-center gap-2"
				>
					{head}
				</h2>
			</section>
		);
	}

	return (
		<Collapsible
			open={open}
			onOpenChange={setOpen}
			render={<section aria-labelledby={`${id}-title`} />}
		>
			<h2 id={`${id}-title`}>
				<CollapsibleTrigger
					render={
						<Button
							variant="ghost"
							className="group/topic h-9 w-full justify-start gap-2 px-2"
						/>
					}
				>
					{head}
					<ChevronRightIcon
						className={cn(
							"size-3.5 shrink-0 text-muted-foreground transition-transform group-data-panel-open/topic:rotate-90 motion-reduce:transition-none",
							summary && !open ? "" : "ml-auto",
						)}
						aria-hidden="true"
					/>
				</CollapsibleTrigger>
			</h2>
			<CollapsibleContent className="flex flex-col gap-1.5 pt-1 pb-2 pl-8">
				{children}
			</CollapsibleContent>
		</Collapsible>
	);
}

export function ItemRow({
	icon: Icon,
	title,
	place,
	trail,
}: {
	icon: LucideIcon;
	title: ReactNode;
	place?: ReactNode;
	trail?: ReactNode;
}) {
	return (
		<Item size="xs" variant="muted">
			<ItemMedia variant="icon">
				<Icon aria-hidden="true" />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle className="w-full min-w-0 text-xs">
					<span className="min-w-0 truncate">{title}</span>
				</ItemTitle>
				{place ? (
					<ItemDescription className="text-xs">{place}</ItemDescription>
				) : null}
			</ItemContent>
			{trail ? (
				<ItemActions className="text-xs text-muted-foreground">
					{trail}
				</ItemActions>
			) : null}
		</Item>
	);
}

export function SummaryRow({
	names,
	reason,
}: {
	names: ReactNode;
	reason: ReactNode;
}) {
	return (
		<p className="flex items-center gap-2 px-2 text-xs">
			<span className="min-w-0 truncate font-mono text-muted-foreground">
				{names}
			</span>
			<span className="ml-auto shrink-0 text-muted-foreground/80">
				{reason}
			</span>
		</p>
	);
}

export function NoteRow({
	icon: Icon,
	title,
	children,
	action,
}: {
	icon: LucideIcon;
	title: ReactNode;
	children?: ReactNode;
	action?: ReactNode;
}) {
	return (
		<Item
			size="xs"
			variant="outline"
			className="border-status-waiting/30 bg-status-waiting/5"
		>
			<ItemMedia variant="icon">
				<Icon className="text-status-waiting" aria-hidden="true" />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle className="text-xs">{title}</ItemTitle>
				{children ? (
					<ItemDescription className="text-xs">{children}</ItemDescription>
				) : null}
			</ItemContent>
			{action ? <ItemActions>{action}</ItemActions> : null}
		</Item>
	);
}

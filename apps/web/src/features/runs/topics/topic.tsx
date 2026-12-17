import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function ItemRow({
	icon: Icon,
	tone,
	title,
	place,
	trail,
}: {
	icon: LucideIcon;
	tone?: string;
	title: ReactNode;
	place?: ReactNode;
	trail?: ReactNode;
}) {
	return (
		<Item size="sm" variant="muted">
			<ItemMedia variant="icon">
				<Icon className={tone} aria-hidden="true" />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle className="w-full min-w-0">
					<span className="min-w-0 truncate">{title}</span>
				</ItemTitle>
				{place ? (
					<ItemDescription className="text-xs">{place}</ItemDescription>
				) : null}
			</ItemContent>
			{trail ? (
				<ItemActions className="gap-1 text-xs text-muted-foreground">
					{trail}
				</ItemActions>
			) : null}
		</Item>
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
			size="sm"
			variant="outline"
			className="border-status-waiting/30 bg-status-waiting/5"
		>
			<ItemMedia variant="icon">
				<Icon className="text-status-waiting" aria-hidden="true" />
			</ItemMedia>
			<ItemContent className="min-w-0">
				<ItemTitle>{title}</ItemTitle>
				{children ? (
					<ItemDescription className="text-xs">{children}</ItemDescription>
				) : null}
			</ItemContent>
			{action ? <ItemActions>{action}</ItemActions> : null}
		</Item>
	);
}

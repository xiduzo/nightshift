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

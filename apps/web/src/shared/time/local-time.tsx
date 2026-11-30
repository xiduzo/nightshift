import { hoverTime, iso } from "@nightshift/client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import type { ReactNode } from "react";

export function LocalTime({
	at,
	children,
	zone,
	device,
	className,
}: {
	at: number;
	children: ReactNode;
	zone?: string;
	device?: string | null;
	className?: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={<time dateTime={iso(at)} className={className} />}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent>{hoverTime(at, { zone, device })}</TooltipContent>
		</Tooltip>
	);
}

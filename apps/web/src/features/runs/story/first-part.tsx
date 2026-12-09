import type { FirstPart } from "@nightshift/client";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { Spinner } from "@nightshift/ui/components/spinner";
import { CircleXIcon } from "lucide-react";

export function FirstPartItem({
	part,
	runFolder,
}: {
	part: FirstPart;
	runFolder: boolean;
}) {
	const working = part === "working";
	return (
		<Item variant="outline" size="sm">
			<ItemMedia
				variant="icon"
				className={working ? "text-status-running" : "text-destructive"}
			>
				{working ? <Spinner /> : <CircleXIcon aria-hidden="true" />}
			</ItemMedia>
			<ItemContent>
				<ItemTitle>
					{working ? "Getting ready" : "Could not get ready"}
				</ItemTitle>
				<ItemDescription>
					{runFolder
						? "Night Shift makes a folder for this run."
						: "Night Shift checks the project and makes a copy of it for this run."}
				</ItemDescription>
			</ItemContent>
		</Item>
	);
}

import { platformName } from "@nightshift/client";
import { Badge } from "@nightshift/ui/components/badge";
import { useQuery } from "@tanstack/react-query";
import { deviceQueries } from "./queries";

export function ThisDeviceName() {
	const overview = useQuery({
		...deviceQueries.overview(),
		staleTime: 60_000,
		meta: { quietErrors: true },
	});
	const computer = overview.data?.thisComputer ?? null;
	const name = computer?.name || "This computer";
	const host = computer?.host.enabled ?? false;

	return (
		<span
			className="flex min-w-0 flex-1 items-center gap-2"
			title={
				computer
					? `${computer.name}, ${platformName(computer.platform)}`
					: undefined
			}
		>
			<span className="truncate">{name}</span>
			{host ? (
				<Badge variant="outline" className="h-4 px-1.5 text-[10px]">
					Host
				</Badge>
			) : null}
		</span>
	);
}

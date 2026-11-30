import { Button } from "@nightshift/ui/components/button";
import { cn } from "@nightshift/ui/lib/utils";

export function Suggestions({
	items,
	disabled = false,
	wrap = false,
	onPick,
	className,
}: {
	items: readonly string[];
	disabled?: boolean;
	wrap?: boolean;
	onPick: (item: string) => void;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex gap-2",
				wrap
					? "flex-wrap"
					: "no-scrollbar scroll-fade-x overflow-x-auto overscroll-x-contain",
				className,
			)}
		>
			{items.map((item) => (
				<Button
					key={item}
					variant="outline"
					size="sm"
					className={cn(
						"font-normal",
						wrap ? "max-w-full min-w-0" : "shrink-0",
					)}
					title={wrap ? item : undefined}
					disabled={disabled}
					onClick={() => onPick(item)}
				>
					{wrap ? <span className="truncate">{item}</span> : item}
				</Button>
			))}
		</div>
	);
}

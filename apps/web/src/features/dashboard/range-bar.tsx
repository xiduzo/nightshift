import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import type { DayRange } from "@/shared/api";

export const PAGE_RANGES = [7, 30, 90] as const satisfies DayRange[];

export function RangeBar({
	value,
	onValueChange,
}: {
	value: DayRange;
	onValueChange: (range: DayRange) => void;
}) {
	return (
		<ToggleGroup
			variant="outline"
			size="sm"
			spacing={0}
			aria-label="Range"
			value={[String(value)]}
			onValueChange={(next) => {
				const range = PAGE_RANGES.find((days) => String(days) === next[0]);
				if (range) onValueChange(range);
			}}
		>
			{PAGE_RANGES.map((days) => (
				<ToggleGroupItem
					key={days}
					value={String(days)}
					className="aria-pressed:bg-secondary"
				>
					{days} days
				</ToggleGroupItem>
			))}
		</ToggleGroup>
	);
}

import { Progress } from "@nightshift/ui/components/progress";

export type StationBar = {
	nodeId: string;
	name: string;
	share: number;
	value: string;
	detail?: string;
};

export function StationBars({
	title,
	rows,
	onSelect,
}: {
	title: string;
	rows: readonly StationBar[];
	onSelect: (nodeId: string) => void;
}) {
	if (rows.length === 0) return null;
	return (
		<div className="flex flex-col gap-2">
			<Caption>{title}</Caption>
			{rows.map((row) => (
				<button
					key={row.nodeId}
					type="button"
					onClick={() => onSelect(row.nodeId)}
					className="flex flex-col gap-1 rounded-sm text-left text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
				>
					<span className="flex justify-between gap-2">
						<span className="truncate">{row.name}</span>
						<span className="flex gap-3 font-mono tabular-nums">
							{row.detail ? (
								<span className="text-muted-foreground">{row.detail}</span>
							) : null}
							{row.value}
						</span>
					</span>
					<Progress value={row.share * 100} className="h-1" />
				</button>
			))}
		</div>
	);
}

export function Caption({ children }: { children: string }) {
	return (
		<h3 className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
			{children}
		</h3>
	);
}

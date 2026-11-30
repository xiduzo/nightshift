export function ActionText({
	label,
	hint,
}: {
	label: string;
	hint?: string | null;
}) {
	return (
		<span className="flex flex-col">
			{label}
			{hint ? (
				<span className="text-xs text-muted-foreground">{hint}</span>
			) : null}
		</span>
	);
}

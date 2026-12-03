export const LINE =
	"grid w-full grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3";

export function NoLine({ className }: { className?: string }) {
	return (
		<span className={LINE}>
			<span />
			<span className={className ?? "text-right text-muted-foreground"}>—</span>
		</span>
	);
}

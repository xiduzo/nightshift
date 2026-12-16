export const LINE =
	"grid h-3.5 w-full grid-cols-[minmax(0,1fr)_4rem] items-center gap-2.5";

export function NoLine({ className }: { className?: string }) {
	return (
		<span className={LINE}>
			<span className="h-px bg-border" />
			<span className={className ?? "text-right text-muted-foreground"}>—</span>
		</span>
	);
}

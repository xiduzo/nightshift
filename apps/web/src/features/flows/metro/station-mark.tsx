import type { MetroStation } from "./metro-model";

export function Mark({
	shape,
	upright,
}: {
	shape: MetroStation["shape"];
	upright: boolean;
}) {
	if (shape === "start")
		return (
			<rect
				x={-14}
				y={-8}
				width={28}
				height={16}
				rx={3}
				fill="var(--foreground)"
			/>
		);
	if (shape === "end")
		return upright ? (
			<rect x={-4} y={-14} width={8} height={28} fill="var(--foreground)" />
		) : (
			<rect x={-14} y={-4} width={28} height={8} fill="var(--foreground)" />
		);
	if (shape === "choice")
		return (
			<rect
				x={-10}
				y={-10}
				width={20}
				height={20}
				rx={2}
				transform="rotate(45)"
				fill="var(--foreground)"
				stroke="var(--background)"
				strokeWidth={3}
			/>
		);
	if (shape === "ghost")
		return (
			<circle
				r={12}
				fill="var(--background)"
				stroke="var(--foreground)"
				strokeWidth={2.5}
				strokeDasharray="4 3"
			/>
		);
	if (shape === "ring")
		return (
			<circle
				r={13}
				fill="var(--background)"
				stroke="var(--foreground)"
				strokeWidth={5}
			/>
		);
	return (
		<circle
			r={10}
			fill="var(--foreground)"
			stroke="var(--background)"
			strokeWidth={3}
		/>
	);
}

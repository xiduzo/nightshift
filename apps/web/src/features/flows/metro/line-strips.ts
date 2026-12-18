import type { After } from "./after";
import { cutCorners } from "./geometry";
import type { MetroLine, Point } from "./metro-model";

export const MARCH = { step: 26, calmSeconds: 9, fastSeconds: 1.6 } as const;

export type ShaderLine = {
	id: string;
	strip: Float32Array;
	width: number;
	color: string;
	rate: number;
	alpha: number;
};

export function stripOf(points: readonly Point[], width: number): Float32Array {
	const half = width / 2;
	const out = new Float32Array(points.length * 8);
	let along = 0;
	for (let i = 0; i < points.length; i++) {
		const p = points[i] as Point;
		if (i > 0) {
			const q = points[i - 1] as Point;
			along += Math.hypot(p.x - q.x, p.y - q.y);
		}
		const [nx, ny] = miterOf(points, i, half);
		out.set(
			[p.x + nx, p.y + ny, along, -1, p.x - nx, p.y - ny, along, 1],
			i * 8,
		);
	}
	return out;
}

function unit(a: Point, b: Point): [number, number] {
	const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
	return [(b.x - a.x) / length, (b.y - a.y) / length];
}

function miterOf(
	points: readonly Point[],
	i: number,
	half: number,
): [number, number] {
	const p = points[i] as Point;
	const before = points[i - 1];
	const after = points[i + 1];
	const [ax, ay] = before ? unit(before, p) : unit(p, after ?? p);
	const [bx, by] = after ? unit(p, after) : [ax, ay];
	const mx = -ay - by;
	const my = ax + bx;
	const length = Math.hypot(mx, my) || 1;
	const ux = mx / length;
	const uy = my / length;
	const scale = Math.min(3, 1 / Math.max(1e-3, ux * -ay + uy * ax));
	return [ux * half * scale, uy * half * scale];
}

export function stripsOf(
	lines: readonly MetroLine[],
): ReadonlyMap<string, Float32Array> {
	return new Map(
		lines
			.filter((line) => moves(line))
			.map((line) => [
				line.id,
				stripOf(cutCorners(line.points, line.cuts), line.width),
			]),
	);
}

export function shaderLines(
	lines: readonly MetroLine[],
	strips: ReadonlyMap<string, Float32Array>,
	after: After | null,
	colorOf: (line: MetroLine) => string,
): ShaderLine[] {
	return lines.flatMap((line) => {
		const strip = strips.get(line.id);
		return strip
			? [
					{
						id: line.id,
						strip,
						width: line.width,
						color: colorOf(line),
						rate:
							after?.lines.has(line.id) === true
								? MARCH.calmSeconds / MARCH.fastSeconds
								: 1,
						alpha: after !== null && !after.lines.has(line.id) ? 0.18 : 1,
					},
				]
			: [];
	});
}

export function moves(line: MetroLine): boolean {
	return line.runs !== 0 && !line.ghost;
}

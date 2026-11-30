import type { Tone } from "@/shared/tone";

export type CaptionPart =
	| string
	| { text: string; mono?: boolean; tone?: Tone };

export type Caption = string | readonly CaptionPart[];

export function captionParts(caption: Caption | undefined): CaptionPart[] {
	if (caption === undefined) return [];
	const parts = typeof caption === "string" ? [caption] : caption;
	return parts.filter((part) => partText(part).trim() !== "");
}

export function partText(part: CaptionPart): string {
	return typeof part === "string" ? part : part.text;
}

export function rowLabel(row: {
	iconLabel?: string;
	title: string;
	overline?: string;
	status?: string;
	caption?: Caption;
	detail?: Caption;
	value?: string;
	valueLabel?: string;
}): string {
	return [
		row.iconLabel,
		row.title,
		row.overline,
		row.status,
		...captionParts(row.caption).map(partText),
		...captionParts(row.detail).map(partText),
		row.valueLabel ?? row.value,
	]
		.filter((part): part is string => part !== undefined && part.trim() !== "")
		.filter((part, index, parts) => parts.indexOf(part) === index)
		.join(", ");
}

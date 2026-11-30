export type Appearance = "dark" | "light" | "system";

export const APPEARANCES: readonly { value: Appearance; label: string }[] = [
	{ value: "dark", label: "Dark" },
	{ value: "light", label: "Light" },
	{ value: "system", label: "System" },
];

export function appearanceOf(kept: string | null | undefined): Appearance {
	return kept === "dark" || kept === "light" ? kept : "system";
}

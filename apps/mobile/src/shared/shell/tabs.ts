import type { ReactNode } from "react";

export type TabBarProps = {
	waiting: number;
	needsLabel: string;
	accessory?: ReactNode;
};

export type AccessoryBarProps = {
	caption: string | null;
	label: string;
	color?: string;
	short: string;
	action: { label: string; disabled: boolean; onPress: () => void } | null;
};

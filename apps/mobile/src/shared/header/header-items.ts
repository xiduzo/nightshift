import type { Stack } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import type { ComponentProps, ReactElement } from "react";

type SfIcon = NonNullable<ComponentProps<typeof Stack.Toolbar.Button>["icon"]>;

export type HeaderItem =
	| {
			kind: "button";
			key: string;
			label: string;
			hint?: string;
			sf: SfIcon;
			icon: LucideIcon;
			text?: string;
			onPress: () => void;
	  }
	| {
			kind: "menu";
			key: string;
			label: string;
			hint?: string;
			sf: SfIcon;
			title: string;
			options: readonly { value: string; label: string }[];
			value: string | null;
			onChange: (value: string) => void;
			disabled?: boolean;
	  }
	| { kind: "view"; key: string; element: ReactElement };

export type HeaderToolbarProps = {
	placement: "left" | "right";
	items: readonly HeaderItem[];
};

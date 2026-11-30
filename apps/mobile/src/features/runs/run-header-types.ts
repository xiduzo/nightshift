import type { NativeIcon } from "@/shared/native-list";

export type HeaderAction = {
	key: string;
	label: string;
	icon: NativeIcon;
	subtitle?: string;
	destructive?: boolean;
	disabled?: boolean;
	onPress: () => void;
};

export type RunHeaderProps = {
	primary: HeaderAction | null;
	menu: readonly HeaderAction[];
	views: readonly HeaderAction[];
};

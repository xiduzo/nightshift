import type { ButtonProps } from "@expo/ui/swift-ui";
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode, Ref } from "react";

export type SFSymbol = NonNullable<ButtonProps["systemImage"]>;

export type NativeIcon = { sf: SFSymbol; lucide: LucideIcon };

export type RowAction = {
	label: string;
	icon: NativeIcon;
	onPress: () => void;
	destructive?: boolean;
	color?: string;
	edge?: "leading" | "trailing";
};

export type NativeListProps = {
	children: ReactNode;
	onRefresh?: () => Promise<unknown>;
};

export type NativeSectionProps = {
	title?: string;
	footer?: string;
	children: ReactNode;
};

export type NativeRowProps = {
	title: string;
	overline?: string;
	subtitle?: string;
	value?: string;
	icon?: NativeIcon;
	iconColor?: string;
	titleColor?: string;
	muted?: boolean;
	onPress?: () => void;
	chevron?: boolean;
	actions?: readonly RowAction[];
	accessibilityLabel?: string;
};

export type NativeTitleRowProps = {
	overline?: string;
	title: string;
	caption?: string;
	captionColor?: string;
};

export type NativeTextRowProps = {
	text: string;
	secondary?: boolean;
	note?: string;
	icon?: NativeIcon;
	iconColor?: string;
	selectable?: boolean;
};

export type NativeOptionRowProps = {
	title: string;
	subtitle?: string;
	color?: string;
	selected: boolean;
	recommended?: boolean;
	disabled?: boolean;
	onPress: () => void;
};

export type NativeToggleRowProps = {
	title: string;
	subtitle?: string;
	value: boolean;
	onChange: (value: boolean) => void;
	disabled?: boolean;
};

export type NativePickerRowProps = {
	title: string;
	value: string;
	options: readonly { value: string; label: string }[];
	onChange: (value: string) => void;
	disabled?: boolean;
};

export type NativeButtonRowProps = {
	label: string;
	icon?: NativeIcon;
	destructive?: boolean;
	disabled?: boolean;
	onPress: () => void;
};

export type NativeLoadingRowProps = { label: string };

export type NativeCustomRowProps = { children: ReactNode };

export type NativeFieldKind =
	| "url"
	| "email"
	| "password"
	| "one-time-code"
	| "code";

export type NativeFieldHandle = { focus: () => void };

export type NativeTextFieldRowProps = {
	label: string;
	value: string;
	onChange: (value: string) => void;
	kind: NativeFieldKind;
	placeholder?: string;
	returnKey?: "next" | "go";
	onSubmit?: () => void;
	ref?: Ref<NativeFieldHandle>;
};

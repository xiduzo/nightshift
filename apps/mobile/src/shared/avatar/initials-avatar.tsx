import {
	Avatar,
	AvatarFallback,
} from "@nightshift/ui-native/components/ui/avatar";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { cn } from "@nightshift/ui-native/lib/utils";

import { initialsOf } from "./initials";

const SIZE = {
	sm: { box: "size-8", text: "text-xs" },
	md: { box: "size-11", text: "text-sm" },
} as const;

export function InitialsAvatar({
	name,
	size = "sm",
	className,
}: {
	name: string;
	size?: keyof typeof SIZE;
	className?: string;
}) {
	return (
		<Avatar alt={name} className={cn(SIZE[size].box, className)}>
			<AvatarFallback>
				<Text className={cn("font-semibold", SIZE[size].text)}>
					{initialsOf(name)}
				</Text>
			</AvatarFallback>
		</Avatar>
	);
}

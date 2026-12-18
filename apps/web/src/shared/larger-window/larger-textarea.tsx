import { Textarea } from "@nightshift/ui/components/textarea";
import { cn } from "@nightshift/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";
import { CodeTextarea } from "@/shared/code";

import {
	LARGER_FIELD,
	LargerWindow,
	LargerWindowButton,
} from "./larger-window";
import { useLargerWindow } from "./use-larger-window";

export function LargerTextarea({
	title,
	language,
	marks,
	className,
	onLarger,
	...props
}: Omit<ComponentProps<typeof Textarea>, "value" | "ref"> & {
	value: string;
	title: ReactNode;
	language?: string;
	marks?: RegExp;
	onLarger?: () => void;
}) {
	const larger = useLargerWindow();
	const field = (large: boolean) => {
		const shared = {
			...props,
			ref: larger.attach,
			className: cn(className, large ? LARGER_FIELD : "pr-9"),
		};
		return language !== undefined || marks !== undefined ? (
			<CodeTextarea {...shared} language={language} marks={marks} />
		) : (
			<Textarea {...shared} />
		);
	};

	return (
		<>
			{larger.open ? null : (
				<div className="relative">
					{field(false)}
					{props.disabled ? null : (
						<LargerWindowButton
							onClick={onLarger ?? (() => larger.show(true))}
						/>
					)}
				</div>
			)}
			<LargerWindow
				open={larger.open}
				onOpenChange={larger.show}
				title={title}
				field={larger.ref}
			>
				{field(true)}
			</LargerWindow>
		</>
	);
}

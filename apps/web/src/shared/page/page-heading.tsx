import { cn } from "@nightshift/ui/lib/utils";
import { type ReactNode, useId } from "react";

export function PageHeading({
	title,
	description,
	actions,
	id,
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
	id?: string;
}) {
	return (
		<div className="flex items-end gap-4">
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<h1 id={id} className="truncate text-2xl font-semibold tracking-tight">
					{title}
				</h1>
				{description ? (
					<p className="text-sm text-muted-foreground">{description}</p>
				) : null}
			</div>
			{actions ? (
				<div className="flex shrink-0 items-center gap-2">{actions}</div>
			) : null}
		</div>
	);
}

export function PageSection({
	title,
	description,
	actions,
	className,
	children,
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className={cn("flex min-w-0 flex-col gap-4", className)}
		>
			<div className="flex items-end gap-4">
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					<h2 id={id} className="text-lg font-semibold tracking-tight">
						{title}
					</h2>
					{description ? (
						<p className="text-sm text-muted-foreground">{description}</p>
					) : null}
				</div>
				{actions ? (
					<div className="flex shrink-0 items-center gap-2">{actions}</div>
				) : null}
			</div>
			{children}
		</section>
	);
}

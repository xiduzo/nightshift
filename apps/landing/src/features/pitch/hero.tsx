import { Badge } from "@nightshift/ui/components/badge";
import type { ReactNode } from "react";

import { EDITOR, EDITOR_DARK } from "./links";

export function Hero({ actions }: { actions: ReactNode }) {
	return (
		<section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-8 px-6 pt-16 pb-12 text-center sm:pt-24">
			<Badge variant="outline">Open source · Pre-alpha</Badge>
			<div className="flex flex-col gap-4">
				<h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
					Stop babysitting your agents.
				</h1>
				<p className="mx-auto max-w-2xl text-lg text-balance text-muted-foreground">
					Draw once how your AI agents and you work together. Night Shift runs
					it on your own computers, day and night, and asks you only what needs
					you.
				</p>
			</div>
			{actions}
			<div className="mt-4 aspect-[8/5] w-full overflow-hidden rounded-xl border shadow-lg">
				<picture>
					<source media="(prefers-color-scheme: dark)" srcSet={EDITOR_DARK} />
					<img
						src={EDITOR}
						width={3200}
						height={2000}
						className="block size-full"
						alt="A flow in the Night Shift editor. A rule reads the logs, an agent finds the cause, and a Gate asks you before a fix."
					/>
				</picture>
			</div>
		</section>
	);
}

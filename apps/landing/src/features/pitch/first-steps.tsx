import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { GET_STARTED } from "./links";

const STEPS = [
	{
		title: "Download the desktop app",
		text: "You need an account for Claude or ChatGPT. Night Shift installs the agent for you.",
	},
	{
		title: "Open the app",
		text: "On a Mac, the first start needs one more step. Open System Settings > Privacy & Security, and choose Open Anyway.",
	},
	{
		title: "Follow Get started on Home",
		text: "It installs an agent, signs you in, and adds your first project.",
	},
	{
		title: "Run a starter flow",
		text: "Open scout-and-pick and give it a topic. You pick a candidate, and an agent writes a report on it.",
	},
];

export function FirstSteps({ actions }: { actions: ReactNode }) {
	return (
		<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
			<h2 className="text-2xl font-semibold tracking-tight">
				Run your first flow
			</h2>
			<ol className="grid gap-2 md:grid-cols-2">
				{STEPS.map(({ title, text }, index) => (
					<li key={title}>
						<Item variant="muted" className="h-full items-start">
							<ItemMedia variant="icon">{index + 1}</ItemMedia>
							<ItemContent>
								<ItemTitle>{title}</ItemTitle>
								<ItemDescription className="line-clamp-none">
									{text}
								</ItemDescription>
							</ItemContent>
						</Item>
					</li>
				))}
			</ol>
			<div className="flex flex-col items-center gap-4 pt-4">
				{actions}
				<Button
					variant="link"
					nativeButton={false}
					render={<a href={GET_STARTED} />}
				>
					Read each step in the user guide
					<ArrowRightIcon data-icon="inline-end" />
				</Button>
			</div>
		</section>
	);
}

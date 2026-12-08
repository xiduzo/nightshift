import {
	Card,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import { ListChecksIcon, NewspaperIcon, ScrollTextIcon } from "lucide-react";

const EXAMPLES = [
	{
		icon: NewspaperIcon,
		title: "A brief each morning",
		text: "An agent reads the news on your topic and writes a short brief.",
	},
	{
		icon: ScrollTextIcon,
		title: "A watch on your logs",
		text: "Each night, a rule checks your logs. An agent finds the cause of a new error and asks you before a fix.",
	},
	{
		icon: ListChecksIcon,
		title: "A shortlist to pick from",
		text: "An agent finds five candidates for a podcast host. You pick one, and it writes a report.",
	},
];

export function Examples() {
	return (
		<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
			<div className="flex flex-col gap-2">
				<h2 className="text-2xl font-semibold tracking-tight">
					Draw the job once
				</h2>
				<p className="max-w-2xl text-muted-foreground">
					A flow holds the steps of a job, the agent for each step, and the
					points where you decide. It runs when you start it, on a schedule, or
					when another tool calls it.
				</p>
			</div>
			<div className="grid gap-4 md:grid-cols-3">
				{EXAMPLES.map(({ icon: Icon, title, text }) => (
					<Card key={title}>
						<CardHeader>
							<Icon className="mb-2 size-5 text-muted-foreground" aria-hidden />
							<CardTitle>{title}</CardTitle>
							<CardDescription>{text}</CardDescription>
						</CardHeader>
					</Card>
				))}
			</div>
		</section>
	);
}

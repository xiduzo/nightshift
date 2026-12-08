import {
	Item,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import {
	BookOpenIcon,
	LaptopIcon,
	ShieldCheckIcon,
	TrendingUpIcon,
} from "lucide-react";

const REASONS = [
	{
		icon: LaptopIcon,
		title: "Your computers, your logins",
		text: "Runs, files, and logins stay on your own computers. The agents use the subscriptions that you already pay for.",
	},
	{
		icon: ShieldCheckIcon,
		title: "You stay in control",
		text: "An agent never adds a step or changes your flow. Every loop has a maximum. Each run shows what each step cost.",
	},
	{
		icon: TrendingUpIcon,
		title: "The cheapest helper that does the job",
		text: "A cheap agent tries first. A strong agent tries again only when a check fails. The last one to try can be you.",
	},
	{
		icon: BookOpenIcon,
		title: "It learns from its runs",
		text: "Agents note what they learn about your project. You choose which notes to keep, and the next runs read them.",
	},
];

export function Reasons() {
	return (
		<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
			<h2 className="text-2xl font-semibold tracking-tight">
				Built to run without you
			</h2>
			<ItemGroup className="grid gap-4 md:grid-cols-2">
				{REASONS.map(({ icon: Icon, title, text }) => (
					<Item key={title} variant="outline" className="items-start">
						<ItemMedia variant="icon">
							<Icon aria-hidden />
						</ItemMedia>
						<ItemContent>
							<ItemTitle>{title}</ItemTitle>
							<ItemDescription className="line-clamp-none">
								{text}
							</ItemDescription>
						</ItemContent>
					</Item>
				))}
			</ItemGroup>
		</section>
	);
}

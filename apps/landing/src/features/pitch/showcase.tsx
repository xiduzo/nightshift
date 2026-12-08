import { Screenshot } from "./screenshot";

const FEATURES = [
	{
		title: "It asks you, then it continues",
		text: "A Gate is a question at a point that you marked. It waits in your inbox with what the agent found. You pick an answer, on your computer or on your phone, and the run continues.",
		shot: "inbox",
		alt: "The Night Shift inbox. A Gate shows three candidates that an agent found, and asks which one you want a report on.",
	},
	{
		title: "Read what each run did and what it cost",
		text: "A run shows each step: what the agent got, what it did, and what it reported. The top line shows the time, the tokens, the cost, and the energy.",
		shot: "run",
		alt: "A finished run in Night Shift. The first step shows its prompt, what the agent did, and its report. The header shows the time, the tokens, the cost, and the energy.",
	},
	{
		title: "Flows start without you",
		text: "Give a flow a schedule, or let another tool start it with a webhook. Each flow shows when it starts and how its last runs ended.",
		shot: "flows",
		alt: "The flows of a project in Night Shift. One flow starts every day at 22:00 and one on Monday at 07:00. Each shows its last runs.",
	},
];

export function Showcase() {
	return (
		<section className="mx-auto flex w-full max-w-5xl flex-col gap-16 px-6 py-12">
			{FEATURES.map(({ title, text, shot, alt }, index) => (
				<div
					key={shot}
					className="grid items-center gap-6 md:grid-cols-5 md:gap-10"
				>
					<div
						className={
							index % 2 === 1
								? "flex flex-col gap-2 md:order-last md:col-span-2"
								: "flex flex-col gap-2 md:col-span-2"
						}
					>
						<h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
						<p className="text-muted-foreground">{text}</p>
					</div>
					<div className="md:col-span-3">
						<Screenshot name={shot} alt={alt} />
					</div>
				</div>
			))}
		</section>
	);
}

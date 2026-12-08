import { createFileRoute } from "@tanstack/react-router";

import { DownloadButtons } from "@/features/download";
import {
	Examples,
	FirstSteps,
	Hero,
	Reasons,
	Showcase,
	SiteFooter,
	SiteHeader,
} from "@/features/pitch";

export const Route = createFileRoute("/")({
	component: LandingPage,
});

function LandingPage() {
	return (
		<div className="flex min-h-svh flex-col">
			<SiteHeader />
			<main className="flex flex-1 flex-col">
				<Hero actions={<DownloadButtons />} />
				<Examples />
				<Showcase />
				<Reasons />
				<FirstSteps actions={<DownloadButtons />} />
			</main>
			<SiteFooter />
		</div>
	);
}

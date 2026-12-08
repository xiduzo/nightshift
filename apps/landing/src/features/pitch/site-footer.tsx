import { Separator } from "@nightshift/ui/components/separator";

import { GUIDE, LICENSE, REPOSITORY } from "./links";

const LINKS = [
	{ label: "GitHub", href: REPOSITORY },
	{ label: "User guide", href: GUIDE },
	{ label: "Apache-2.0 license", href: LICENSE },
];

export function SiteFooter() {
	return (
		<footer className="mx-auto w-full max-w-5xl px-6 pb-10">
			<Separator className="mb-6" />
			<nav className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
				{LINKS.map(({ label, href }) => (
					<a
						key={label}
						href={href}
						className="underline-offset-4 hover:text-foreground hover:underline"
					>
						{label}
					</a>
				))}
			</nav>
		</footer>
	);
}

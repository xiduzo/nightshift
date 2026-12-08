import { Button } from "@nightshift/ui/components/button";

import { GUIDE, MOON, REPOSITORY } from "./links";

export function SiteHeader() {
	return (
		<header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
			<div className="flex items-center gap-2 font-semibold">
				<img src={MOON} alt="" width={28} height={28} />
				Night Shift
			</div>
			<nav className="flex items-center gap-1">
				<Button
					variant="ghost"
					nativeButton={false}
					render={<a href={GUIDE} />}
				>
					User guide
				</Button>
				<Button
					variant="ghost"
					nativeButton={false}
					render={<a href={REPOSITORY} />}
				>
					GitHub
				</Button>
			</nav>
		</header>
	);
}

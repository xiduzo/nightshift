import { Button } from "@nightshift/ui/components/button";
import { DownloadIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { DOWNLOADS, RELEASES, type System, systemOf } from "./release";

export function DownloadButtons() {
	const [system, setSystem] = useState<System | undefined>("mac");
	useEffect(() => setSystem(systemOf(navigator.userAgent)), []);

	return (
		<div className="flex flex-col items-center gap-3">
			<div className="flex flex-wrap justify-center gap-3">
				{DOWNLOADS.map((download) => (
					<Button
						key={download.system}
						size="lg"
						variant={download.system === system ? "default" : "outline"}
						className="px-4"
						nativeButton={false}
						render={<a href={download.href} />}
					>
						<DownloadIcon data-icon="inline-start" />
						{download.label}
					</Button>
				))}
			</div>
			<p className="text-sm text-muted-foreground">
				For a Mac with Apple silicon, or a Linux computer (x64).{" "}
				<a
					href={RELEASES}
					className="underline underline-offset-4 hover:text-foreground"
				>
					See all releases
				</a>
			</p>
		</div>
	);
}

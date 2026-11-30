import { useEffect } from "react";
import { toast } from "sonner";

type DesktopDownload = {
	state: "started" | "completed" | "failed";
	id: string;
	name: string;
};

export function DesktopDownloads() {
	useEffect(() => {
		const show = (event: Event) => {
			const { state, id, name } = (event as CustomEvent<DesktopDownload>)
				.detail;
			if (state === "started") toast(`Downloading ${name}…`, { id });
			if (state === "completed") {
				toast.success(`${name} is in your Downloads folder.`, { id });
			}
			if (state === "failed") {
				toast.error(`The download of ${name} stopped. Try again.`, { id });
			}
		};
		window.addEventListener("nightshift:download", show);
		return () => window.removeEventListener("nightshift:download", show);
	}, []);
	return null;
}

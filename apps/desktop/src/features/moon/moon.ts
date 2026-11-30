import { HOUR_MS, type MoonPhase, moonPhase } from "@nightshift/time";

export type MoonIcons = {
	tray: (image: string) => void;
	dock: (path: string) => void;
	viewsFolder: string;
};

export const trayImage = (phase: MoonPhase) => `views://moon/tray-${phase}.png`;

export function followMoon(
	icons: MoonIcons,
	at = () => moonPhase(),
): () => void {
	let shown: MoonPhase | undefined;
	const show = () => {
		const phase = at();
		if (phase === shown) return;
		shown = phase;
		icons.tray(trayImage(phase));
		try {
			icons.dock(`${icons.viewsFolder}/moon/dock-${phase}.png`);
		} catch (error) {
			console.warn("The Dock icon did not change:", error);
		}
	};
	show();
	const timer = setInterval(show, HOUR_MS);
	return () => clearInterval(timer);
}

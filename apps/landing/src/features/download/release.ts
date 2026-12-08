const LATEST = "https://github.com/xiduzo/nightshift/releases/latest/download";

export const RELEASES = "https://github.com/xiduzo/nightshift/releases";

export type System = "mac" | "linux";

export type Download = { system: System; label: string; href: string };

export const DOWNLOADS: Download[] = [
	{
		system: "mac",
		label: "Download for Mac",
		href: `${LATEST}/macos-arm64-NightShift.dmg`,
	},
	{
		system: "linux",
		label: "Download for Linux",
		href: `${LATEST}/linux-x64-NightShift-Setup.tar.gz`,
	},
];

export function systemOf(userAgent: string): System | undefined {
	if (/Android|iPhone|iPad|iPod/i.test(userAgent)) return undefined;
	if (/Macintosh|Mac OS X/i.test(userAgent)) return "mac";
	if (/Linux|X11/i.test(userAgent)) return "linux";
	return undefined;
}

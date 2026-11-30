export function serverUrlFor(
	built: string,
	page: {
		origin: string;
		servedByDaemon: boolean;
		desktopDaemonUrl?: string;
	} | null,
): string {
	if (page?.servedByDaemon) return page.origin;
	return (page?.desktopDaemonUrl ?? built).replace(/\/$/, "");
}

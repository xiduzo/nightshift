export function hasProject(
	project: { folder: boolean },
	hasClone: boolean,
): boolean {
	return hasClone || project.folder === false;
}

export function projectOn(
	project: { folder: boolean },
	clones: readonly { deviceId: string }[],
): (deviceId: string) => boolean {
	const withClone = new Set(clones.map((c) => c.deviceId));
	return (deviceId) => hasProject(project, withClone.has(deviceId));
}

export function takesRuns(device: {
	online: boolean;
	hasClone: boolean;
	dev?: boolean;
}): boolean {
	return device.online && device.hasClone && !device.dev;
}

export function lastResort(
	devices: readonly (Parameters<typeof takesRuns>[0] & { deviceId: string })[],
	lastRun: string | null | undefined,
): string[] {
	return devices
		.filter(takesRuns)
		.map((d) => d.deviceId)
		.sort((a, b) => Number(b === lastRun) - Number(a === lastRun));
}

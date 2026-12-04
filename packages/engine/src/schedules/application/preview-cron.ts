import { cronError, describeCron } from "@nightshift/flows";
import { nextCronTimes } from "@nightshift/time/cron";
import type { Clock } from "./ports";

export type PreviewCronPorts = { clock: Clock };

export type PreviewCron = {
	cron: string;
	count?: number | undefined;
	timeZone?: string | undefined;
};

export type CronPreview = {
	error: string | null;
	description: string | null;
	times: number[];
};

export const previewCron =
	(ports: PreviewCronPorts) =>
	async (request: PreviewCron): Promise<CronPreview> => {
		const error = cronError(request.cron);
		return {
			error,
			description: error ? null : describeCron(request.cron),
			times: error
				? []
				: nextCronTimes(
						request.cron,
						ports.clock(),
						request.count ?? 3,
						request.timeZone,
					),
		};
	};

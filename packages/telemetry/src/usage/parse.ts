import { USAGE_EVENT, usageEventSchema } from "@nightshift/semconv";

export function parseUsageEvent(event: { name: string }): unknown {
	if (!(event.name in usageEventSchema)) {
		throw new Error("Unknown usage event.");
	}
	const schema = usageEventSchema[event.name as keyof typeof usageEventSchema];
	return schema.parse(event);
}

export function sampleUsageEvent(): { name: string } {
	return { name: USAGE_EVENT.scheduleFired };
}

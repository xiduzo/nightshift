export const PHONE_DELAYS: readonly number[] = [0, 1, 3, 5, 10, 15, 30, 60];

export function phoneDelayLabel(minutes: number): string {
	if (minutes === 0) return "No delay";
	if (minutes === 60) return "1 hour";
	return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

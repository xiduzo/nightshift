export const USAGE_ON_HOST =
	"Your Host keeps the settings of this Space. Change usage on your Host.";

export function usageAllowed(usageOn: readonly boolean[]): boolean {
	return usageOn.every((on) => on);
}

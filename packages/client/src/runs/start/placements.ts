export type PlacementChoice = {
	deviceId: string;
	name: string;
	thisDevice: boolean;
	offers?: string[];
	ownerName?: string;
	online: boolean;
	lastRun?: boolean;
	default?: boolean;
};

export function hostOwnerHint(
	choice: Pick<PlacementChoice, "thisDevice" | "offers" | "ownerName">,
): string | null {
	if (!choice.thisDevice || choice.offers === undefined) return null;
	const owner = choice.ownerName;
	if (!owner) {
		return choice.offers.length === 0
			? "This Host belongs to another person. It offers no profiles to this Space."
			: `This Host belongs to another person. It offers ${choice.offers.join(", ")} to this Space.`;
	}
	return choice.offers.length === 0
		? `This Host belongs to ${owner}. ${owner} has not offered it to this Space.`
		: `This Host belongs to ${owner}. ${owner} offers ${choice.offers.join(", ")} to this Space.`;
}

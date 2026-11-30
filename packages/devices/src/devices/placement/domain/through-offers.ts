export function throughOffers(
	personId: string | null,
	ownerId: string | null,
): boolean {
	return personId !== null && personId !== ownerId;
}

export function listedThroughOffers(device: {
	offers?: readonly string[];
}): boolean {
	return device.offers !== undefined;
}

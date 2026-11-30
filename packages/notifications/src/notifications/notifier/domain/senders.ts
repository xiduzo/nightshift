export type SenderFacts = {
	isHost(): boolean;
	hostedElsewhere(spaceId: string): Promise<boolean>;
	ownPersonalSpaceId(): Promise<string | null>;
};

export function oneSenderPerSpace(
	facts: SenderFacts,
): (spaceId: string) => Promise<boolean> {
	return async (spaceId) => {
		if (await facts.hostedElsewhere(spaceId)) return false;
		if (facts.isHost()) return true;
		return (await facts.ownPersonalSpaceId()) === spaceId;
	};
}

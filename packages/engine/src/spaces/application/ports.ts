export type SpacePolicies = {
	setUsage(spaceId: string, enabled: boolean): Promise<boolean>;
	usageOn(): Promise<boolean[]>;
};

export type DeviceDirectory = {
	selfId(): Promise<string>;
	selfOwnerId(): Promise<string | null>;
	names(ids: readonly string[]): Promise<Map<string, string>>;
	hostedElsewhere(spaceId: string): Promise<boolean>;
	hostOf(spaceId: string): Promise<string | null>;
};

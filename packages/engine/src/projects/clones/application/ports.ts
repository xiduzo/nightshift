/** @filledBy auth/spaces */
export type KnownSpaces = {
	exists(spaceId: string): Promise<boolean>;
};

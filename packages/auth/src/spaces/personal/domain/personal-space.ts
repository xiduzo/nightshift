export const LOCAL_EMAIL = "local@nightshift.invalid";

export function personalSpaceName(keptBy?: string): string {
	return keptBy === undefined ? "Personal" : `Personal on ${keptBy}`;
}

export function personalSlug(personId: string): string {
	return `personal-${personId}`;
}

export type OwnedDevice = {
	ownerId: string | null;
	setOwner(personId: string): Promise<void>;
};

type RowStatement = {
	readonly _: { readonly dialect: "sqlite"; readonly result: unknown };
};

export type RowBatch = readonly RowStatement[];

export const notPersonal = (spaceId: string, personId: string) =>
	`The Space ${spaceId} is not the personal Space of ${personId}.`;
export const OWN_PLACE = "A Space cannot take its own place.";
export const notHere = (spaceId: string) =>
	`The Space ${spaceId} is not on this Replica.`;
export const hereAlready = (spaceId: string) =>
	`The Space ${spaceId} is on this Replica already.`;

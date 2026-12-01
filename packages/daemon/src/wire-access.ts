import {
	type createSpaceDocuments,
	memberRole,
	wireAccess,
	wireComputer,
} from "@nightshift/engine";

type AccessDeps = Parameters<typeof wireAccess>[0];
type SpaceDocuments = ReturnType<typeof createSpaceDocuments>;

export function wireDaemonAccess(deps: {
	db: AccessDeps["members"]["db"];
	spaces: Pick<SpaceDocuments, "open">;
	ownerId: string;
}) {
	const { openSpace, mayAct } = wireAccess({
		log: {
			row: async () => {
				throw new Error("unused");
			},
			walkedHere: async () => false,
		},
		members: {
			db: deps.db,
			documentRole: async (spaceId, personId) =>
				memberRole(await deps.spaces.open(spaceId), personId),
		},
	});
	return {
		access: { openSpace, mayAct },
		computerAccess: wireComputer({ id: () => deps.ownerId }),
	};
}

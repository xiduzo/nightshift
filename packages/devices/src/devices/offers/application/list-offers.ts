import type { RunSummary } from "@nightshift/engine";
import type { OfferCaps } from "../../../contract";
import { listOfferSpaces } from "./list-offer-spaces";
import type {
	DeviceOffers,
	HostSpaces,
	Memberships,
	Profiles,
	Registry,
	SpaceOffers,
	SpaceReads,
} from "./ports";

export type OfferRun = {
	id: string;
	title: string;
	status: RunSummary["status"];
	startedBy: string | null;
	createdAt: number;
};

export type OfferView = OfferCaps & {
	spaceId: string;
	spaceName: string;
	profile: string;
	profileName: string;
	offeredAt: number;
	listed: boolean;
	runs: OfferRun[];
};

export type ListOffersPorts = {
	deviceOffers: DeviceOffers;
	spaceOffers: Pick<SpaceOffers, "list">;
	memberships: Memberships;
	profiles: Profiles;
	hostSpaces: HostSpaces;
	registry: Pick<Registry, "homePersons">;
	spaceReads: SpaceReads;
	self: { id: string };
	ownerId: string;
};

export const listOffers =
	(ports: ListOffersPorts) => async (): Promise<OfferView[]> => {
		const nameOrId = (profile: string) =>
			ports.profiles.get(profile)?.name ?? profile;
		const views: OfferView[] = [];
		const offerable = await listOfferSpaces(ports)();
		const spaceNameOf = async (spaceId: string) =>
			offerable.find((s) => s.id === spaceId)?.name ??
			(await ports.memberships.spacesOf(ports.ownerId)).find(
				(s) => s.id === spaceId,
			)?.name ??
			"A Space you left";

		for (const offer of ports.deviceOffers.list(nameOrId)) {
			const listed = (await ports.spaceOffers.list(offer.spaceId)).some(
				(o) => o.deviceId === ports.self.id && o.profile === offer.profile,
			);
			const me = await ports.memberships.personInSpace(
				offer.spaceId,
				ports.ownerId,
			);
			const runs = [];
			for (const r of (await ports.spaceReads.listRuns(offer.spaceId))
				.filter(
					(r) =>
						r.device.id === ports.self.id &&
						r.startedBy !== null &&
						r.startedBy.id !== me,
				)
				.slice(0, 10)) {
				runs.push({
					id: r.id,
					title: r.title,
					status: r.status,
					startedBy:
						r.startedBy?.name ??
						(r.startedBy
							? await ports.spaceReads.memberName(offer.spaceId, r.startedBy.id)
							: null),
					createdAt: r.createdAt,
				});
			}
			views.push({
				...offer,
				spaceName: await spaceNameOf(offer.spaceId),
				listed,
				runs,
			});
		}
		return views;
	};

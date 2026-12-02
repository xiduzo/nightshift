import { type OwnDevice, personOf } from "../contract";
import { followOwnStep } from "../log";
import type { PeerContext, Peers, PeersFactory } from "../peers";
import type { PlacedDevice } from "../runs/placement";
import { planNodes } from "../wire-start";

export const alonePeers: PeersFactory = (context: PeerContext): Peers => {
	const { device } = context;

	async function here(spaceId: string, projectId: string): Promise<OwnDevice> {
		const project = await context.projects.find(projectId, spaceId);
		return {
			deviceId: await context.walkerId(),
			name: device.name,
			thisDevice: true,
			online: true,
			hasClone: project.repoPath !== null || project.folder === false,
		};
	}

	const ownDevices = async (
		spaceId: string,
		_personId: string,
		projectId: string,
	) => [await here(spaceId, projectId)];

	return {
		placement: {
			async plan({ start, project, byPerson }) {
				const walker: PlacedDevice = {
					device,
					id: device.id,
					name: device.name,
					thisDevice: true,
					hasClone: project.repoPath !== null || project.folder === false,
				};
				const self = await context.walkerId();
				return planNodes(
					start,
					{
						walker,
						byId: async (id) =>
							id === device.id || id === self ? walker : null,
						nodeDevice: async (id) =>
							id === device.id || id === self ? walker : null,
						profileFor: context.profiles.here,
						lastKnown: context.profiles.lastKnown,
						flows: context.flows,
					},
					start.startedBy ?? context.ownerId(),
					byPerson,
				);
			},
			deviceById: () => device,
			moveTo: async () => null,
			devicesFor: ownDevices,
			async placements(spaceId, personId, projectId) {
				return (await ownDevices(spaceId, personId, projectId))
					.filter((d) => d.online && d.hasClone)
					.map(({ deviceId, name, thisDevice }) => ({
						deviceId,
						name,
						thisDevice,
					}));
			},
		},
		offers: {
			async schedulesWithOffers(_project, _spaceId, actor, schedules) {
				if (!actor || personOf(actor) === null) return [...schedules];
				return schedules.map(({ person: _old, ...rest }) => rest);
			},
		},
		runs: {
			async walkers(_spaceId, ids) {
				const self = await context.walkerId();
				return new Map(
					[...new Set(ids)].map((id) => {
						const mine = id === self || id === device.id;
						return [
							id,
							{ id, name: mine ? device.name : null, thisDevice: mine },
						];
					}),
				);
			},
			pendingCommands: async () => new Map(),
			stepEntries: (step, afterSeq, signal) =>
				followOwnStep(
					{
						watch: context.history.watch,
						stepEnded: async (step) =>
							(await context.runs.stepStamp(step))?.ended === true,
						ownEntries: context.history.ownTranscript,
						archived: async () => null,
					},
					step,
					afterSeq,
					signal,
				),
			async keepWalk() {
				throw new Error("This computer is alone. It has no archive.");
			},
			archived: async () => null,
			unsent: async () => new Set(),
		},
		async pathsFor(_spaceId, actor) {
			const viewer = actor ? personOf(actor) : null;
			return async (summary) => {
				if (viewer === null) return summary;
				const owner = summary.device.thisDevice ? context.ownerId() : null;
				if (owner === viewer) return summary;
				return {
					...summary,
					worktreePath: "",
					...("takeOverCommand" in summary ? { takeOverCommand: null } : {}),
				};
			};
		},
	};
};

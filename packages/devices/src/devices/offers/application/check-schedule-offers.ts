import type { Actor, OwnDevice } from "@nightshift/engine";
import type { FlowNode, FlowSources, Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { type DeviceOffer, offerRefusal, spaceOffers } from "../domain/offers";

export type CheckScheduleOffersPorts = {
	documents: {
		open(spaceId: string): Promise<{ offers: { values(): Iterable<unknown> } }>;
	};
	devicesFor(
		spaceId: string,
		personId: string,
		projectId: string,
	): Promise<OwnDevice[]>;
	keeper(spaceId: string): Promise<string>;
	offersHere(spaceId: string): Promise<DeviceOffer[]>;
	mayUseOffers?: (spaceId: string, personId: string) => Promise<boolean>;
	personInSpace(spaceId: string, personId: string): Promise<string>;
	flowsForRun(
		sources: FlowSources,
		input: { projectId: string; flowName: string },
	): {
		flow: { nodes: FlowNode[] };
		calledFlows: Record<string, { nodes: FlowNode[] }>;
	};
};

export const checkScheduleOffers =
	(ports: CheckScheduleOffersPorts) =>
	async (
		project: { id: string; flows(): Promise<FlowSources> },
		spaceId: string,
		actor: Actor,
		schedules: readonly Schedule[],
	): Promise<Schedule[]> => {
		const person = "personId" in actor ? actor.personId : null;
		if (person === null || schedules.length === 0) return [...schedules];
		const personId = await ports.personInSpace(spaceId, person);
		const devices = await ports.devicesFor(spaceId, personId, project.id);
		const document = await ports.documents.open(spaceId);
		const keeperId = await ports.keeper(spaceId);
		const theirs = devices.find((d) => d.deviceId === keeperId) ?? null;
		if (theirs === null) {
			throw new Refusal(
				"conflict",
				"Schedules run on the Host of this Space. Its owner offers you nothing there yet.",
			);
		}
		const out: Schedule[] = [];
		for (const schedule of schedules) {
			const { person: _old, ...rest } = schedule;
			if (theirs.offers === undefined) {
				out.push(rest);
				continue;
			}
			let nodes: FlowNode[] = [];
			try {
				const flowName = schedule.flow;
				if (flowName === undefined) throw new Error("No flow.");
				const loaded = ports.flowsForRun(await project.flows(), {
					projectId: project.id,
					flowName,
				});
				nodes = [loaded.flow, ...Object.values(loaded.calledFlows)]
					.flatMap((f) => f.nodes)
					.filter(
						(n) =>
							!("device" in n) || !n.device || n.device === theirs.deviceId,
					);
			} catch {}
			const refusal = offerRefusal(nodes, {
				deviceName: theirs.name,
				offers: theirs.thisDevice
					? await ports.offersHere(spaceId)
					: spaceOffers(document, theirs.deviceId),
				mayUse: (await ports.mayUseOffers?.(spaceId, personId)) ?? false,
			});
			if (refusal !== null) {
				throw new Refusal(
					"conflict",
					`The schedule "${schedule.id}" runs on another person's computer. ${refusal}`,
				);
			}
			out.push({ ...rest, person: personId });
		}
		return out;
	};

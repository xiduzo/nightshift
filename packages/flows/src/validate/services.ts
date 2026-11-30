import { type Flow, type FlowNode, profileOf, touchesDevice } from "../flow";
import { type ServiceNode, serviceSection } from "../nodes";
import { nodesWithin, sectionPath } from "../sections";
import type { Report } from "./issues";

export function checkServicePlacement(flow: Flow, error: Report): void {
	for (const service of flow.nodes) {
		if (service.type !== "service") continue;
		const own = placeOf(service);
		for (const node of scopeOf(flow, service)) {
			if (node.id === service.id || !runsOnDevice(node)) continue;
			const there = placeOf(node);
			if (!differs(own, there)) continue;
			const where =
				there.kind === "device" && own.kind === "device"
					? `Node "${node.id}" and the service "${service.id}" name different devices.`
					: `Node "${node.id}" runs on ${words(there)}, but the service "${service.id}" runs on ${words(own)}.`;
			error(
				`${where} Every step while the service runs must run on its device. Give them the same device.`,
				{ nodeId: node.id },
			);
		}
	}
}

type Place =
	| { kind: "device"; device: string }
	| { kind: "profile"; device: string }
	| { kind: "run" };

function placeOf(node: FlowNode): Place {
	const profile = profileOf(node);
	if (profile !== undefined) return { kind: "profile", device: profile.device };
	const device = "device" in node ? node.device : undefined;
	if (device !== undefined) return { kind: "device", device };
	return { kind: "run" };
}

function differs(a: Place, b: Place): boolean {
	if (a.kind === "profile" && b.kind === "profile")
		return a.device !== b.device;
	if (a.kind === "profile" || b.kind === "profile") return false;
	if (a.kind === "device" && b.kind === "device") {
		return a.device !== b.device;
	}
	return a.kind !== b.kind;
}

function words(place: Place): string {
	switch (place.kind) {
		case "device":
			return "the device it names";
		case "profile":
			return "the device of its profile";
		case "run":
			return "the run's device";
	}
}

function scopeOf(flow: Flow, service: ServiceNode): FlowNode[] {
	const id = serviceSection(service);
	if (id === null) return flow.nodes;
	const section = sectionPath(flow, id).at(-1);
	if (!section) return [];
	const inside = new Set(nodesWithin(flow, section));
	return flow.nodes.filter((node) => inside.has(node.id));
}

function runsOnDevice(node: FlowNode): boolean {
	return touchesDevice(node) || node.type === "call";
}

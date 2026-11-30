import {
	type AgentNode,
	type FlowNode,
	nameSchema,
	type permissionModeSchema,
	touchesDevice,
} from "@nightshift/flows";
import { z } from "zod";
import { offerCapsSchema } from "../../../contract";

type OfferMap = {
	values(): Iterable<unknown>;
	has(key: string): boolean;
	get(key: string): unknown;
	set(key: string, value: unknown): unknown;
	delete(key: string): void;
};

export type OfferDocument = {
	offers: OfferMap;
	change(fn: () => void): Promise<void>;
};

export const PERMISSION_ORDER = [
	"plan",
	"default",
	"acceptEdits",
	"auto",
	"bypassPermissions",
] as const satisfies readonly z.infer<typeof permissionModeSchema>[];
export type PermissionMode = (typeof PERMISSION_ORDER)[number];

export function withinCap(mode: PermissionMode, cap: PermissionMode): boolean {
	const at = PERMISSION_ORDER.indexOf(mode);
	return at !== -1 && at <= PERMISSION_ORDER.indexOf(cap);
}

export function clampToCap(
	mode: PermissionMode,
	cap: PermissionMode,
): PermissionMode {
	return withinCap(mode, cap) ? mode : cap;
}

const deviceOfferSchema = offerCapsSchema.extend({
	spaceId: z.string().min(1),
	profile: z.string().min(1),
	offeredAt: z.number(),
});
export type DeviceOfferEntry = z.infer<typeof deviceOfferSchema>;
export type DeviceOffer = DeviceOfferEntry & { profileName: string };

const spaceOfferSchema = offerCapsSchema.extend({
	deviceId: z.string().min(1),
	deviceName: z.string(),
	profile: z.string().min(1),
	profileName: nameSchema,
	offeredAt: z.number(),
	by: z.string().nullable(),
});
export type SpaceOffer = z.output<typeof spaceOfferSchema>;

const deviceKey = (spaceId: string, profile: string) => `${spaceId}/${profile}`;
const spaceKey = (deviceId: string, profile: string) =>
	`${deviceId}/${profile}`;

export function deviceOffers(
	document: { offers: Pick<OfferMap, "values"> },
	nameOf: (profile: string) => string | null,
): DeviceOffer[] {
	const offers: DeviceOffer[] = [];
	for (const value of document.offers.values()) {
		const parsed = deviceOfferSchema.safeParse(value);
		if (!parsed.success) continue;
		const profileName = nameOf(parsed.data.profile);
		if (profileName !== null) offers.push({ ...parsed.data, profileName });
	}
	return offers.sort((a, b) => a.offeredAt - b.offeredAt);
}

export function setDeviceOffer(
	document: OfferDocument,
	offer: DeviceOfferEntry,
): Promise<void> {
	return document.change(() => {
		document.offers.set(deviceKey(offer.spaceId, offer.profile), offer);
	});
}

export function removeDeviceOffer(
	document: OfferDocument,
	spaceId: string,
	profile: string,
): Promise<void> {
	const key = deviceKey(spaceId, profile);
	if (!document.offers.has(key)) return Promise.resolve();
	return document.change(() => {
		document.offers.delete(key);
	});
}

export function spaceOffers(
	document: { offers: Pick<OfferMap, "values"> },
	deviceId?: string,
): SpaceOffer[] {
	const offers: SpaceOffer[] = [];
	for (const value of document.offers.values()) {
		const parsed = spaceOfferSchema.safeParse(value);
		if (!parsed.success) continue;
		if (deviceId !== undefined && parsed.data.deviceId !== deviceId) continue;
		offers.push(parsed.data);
	}
	return offers.sort((a, b) => a.offeredAt - b.offeredAt);
}

export function publishOffer(
	document: { offers: Pick<OfferMap, "set"> },
	offer: SpaceOffer,
): void {
	document.offers.set(spaceKey(offer.deviceId, offer.profile), offer);
}

export function unpublishOffer(
	document: { offers: Pick<OfferMap, "has" | "delete"> },
	deviceId: string,
	profile: string,
): boolean {
	const key = spaceKey(deviceId, profile);
	if (!document.offers.has(key)) return false;
	document.offers.delete(key);
	return true;
}

export function inForce(
	own: readonly DeviceOffer[],
	listed: readonly SpaceOffer[],
	spaceId: string,
): DeviceOffer[] {
	const published = new Set(listed.map((o) => o.profile));
	return own.filter((o) => o.spaceId === spaceId && published.has(o.profile));
}

function names(offers: readonly { profileName: string }[]): string {
	return offers.map((o) => `"${o.profileName}"`).join(", ");
}

export function offersNothingOr(
	deviceName: string,
	offers: readonly { profileName: string }[],
	not?: string,
): string {
	if (offers.length === 0) {
		return `${deviceName} offers nothing to this Space. Its owner can offer a profile in Settings.`;
	}
	return `${deviceName} offers ${names(offers)} to this Space${not ? `, not "${not}"` : ""}.`;
}

const OWN_SETTINGS = [
	"harness",
	"model",
	"effort",
	"clis",
	"connections",
] as const satisfies readonly (keyof AgentNode)[];

export function offerFor<O extends { profile: string }>(
	offers: readonly O[],
	profile: string,
): O | undefined {
	return offers.find((o) => o.profile === profile);
}

export function offersNothing(deviceName: string): string {
	return `${deviceName} is not your device. It offers nothing to this Space. A run can use your own devices, or a profile another person offers to this Space.`;
}

export function hostOffersNothing(hostName: string, ownerName: string): string {
	return `The Host ${hostName} belongs to ${ownerName}. Ask them to offer its profiles to your Personal, or pick one of your own devices.`;
}

export function offerRefusal(
	nodes: readonly FlowNode[],
	placed: {
		deviceName: string;
		offers: readonly {
			profile: string;
			profileName: string;
			permissionCap: PermissionMode;
		}[];
		mayUse: boolean;
	},
): string | null {
	const { deviceName, offers } = placed;
	if (!nodes.some(touchesDevice)) return null;
	if (!placed.mayUse) {
		return `${deviceName} is not your device, and your role in this Space does not let you use what others offer.`;
	}
	if (offers.length === 0) return offersNothing(deviceName);
	const others = nodes.filter((n) => n.type !== "agent" && touchesDevice(n));
	if (others.length > 0) {
		return `${deviceName} is not your device. It runs only Agent nodes with a profile its owner offers to this Space, not ${others.map((n) => `"${n.id}"`).join(", ")}. Choose one of your own devices for this run.`;
	}
	for (const node of nodes) {
		if (node.type !== "agent") continue;
		const profile = node.profile;
		const offer =
			profile !== undefined
				? offers.find((o) => o.profile === profile.profile)
				: undefined;
		if (profile === undefined || !offer) {
			return profile === undefined
				? `The Agent node "${node.id}" names no profile. ${offersNothingOr(deviceName, offers)}`
				: `${offersNothingOr(deviceName, offers)} Change the profile of "${node.id}".`;
		}
		const own = OWN_SETTINGS.filter((field) => node[field] !== undefined);
		if (own.length > 0) {
			return `The Agent node "${node.id}" sets its own ${own.join(", ")}. On ${deviceName}, the offered profile "${offer.profileName}" runs as its owner set it. Remove them from the node.`;
		}
		if (
			node.permissionMode !== undefined &&
			!withinCap(node.permissionMode, offer.permissionCap)
		) {
			return `The Agent node "${node.id}" asks for the permission mode ${node.permissionMode}, but ${deviceName} offers "${offer.profileName}" with ${offer.permissionCap} at most. Choose ${offer.permissionCap} or a narrower mode.`;
		}
	}
	return null;
}

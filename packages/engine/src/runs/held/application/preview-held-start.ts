import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { waitUntil } from "../domain/held-start";
import type { StartHours } from "./ports";

export type PreviewHeldStartPorts = {
	openSpace: Access["openSpace"];
	hours: StartHours;
	now(): number;
};

export type HeldStartPreview = {
	at: number;
	share: number;
	now: boolean;
} | null;

export const previewHeldStart =
	(ports: PreviewHeldStartPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; waitMinutes: number; stopAt?: number },
	): Promise<HeldStartPreview> => {
		await ports.openSpace(actor, { spaceId: request.spaceId });
		const at = ports.now();
		const latest = waitUntil(at, request.waitMinutes, request.stopAt);
		return latest > at ? ports.hours.pick(at, latest) : null;
	};

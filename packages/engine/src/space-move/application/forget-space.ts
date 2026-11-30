import type { MoveStore, SpaceEntries } from "./ports";

export type ForgetSpacePorts = {
	moveStore: Pick<MoveStore, "spaceExists" | "holdsRows" | "forgetRows">;
	spaceEntries: Pick<SpaceEntries, "forget">;
};

export const forgetSpace =
	(ports: ForgetSpacePorts) =>
	async (request: { spaceId: string }): Promise<boolean> => {
		const { spaceId } = request;
		if (await ports.moveStore.spaceExists(spaceId)) return false;
		if (await ports.moveStore.holdsRows(spaceId)) return false;
		await ports.moveStore.forgetRows(spaceId);
		await ports.spaceEntries.forget(spaceId);
		return true;
	};

import { LOCAL_EMAIL, type OwnedDevice } from "../domain/personal-space";
import type { LocalPersonStore } from "./ports";

export type FindLocalPersonPorts = {
	localPersonStore: LocalPersonStore;
	claimHostAdmin: (request: { personId: string }) => Promise<void>;
	ensurePersonalSpace: (request: { personId: string }) => Promise<string>;
	newId: () => string;
	accountName: () => string;
};

export type FindLocalPerson = { self: OwnedDevice };

export const findLocalPerson =
	(ports: FindLocalPersonPorts) =>
	async (
		request: FindLocalPerson,
	): Promise<{ userId: string; spaceId: string }> => {
		const { self } = request;
		const store = ports.localPersonStore;
		const name = ports.accountName();
		let person = self.ownerId ? await store.find(self.ownerId) : null;
		if (!person) person = await store.findByEmail(LOCAL_EMAIL);
		let userId = person?.id;
		if (!userId) {
			userId = ports.newId();
			await store.add({ id: userId, name, email: LOCAL_EMAIL, role: "user" });
			await ports.claimHostAdmin({ personId: userId });
		}
		if (self.ownerId !== userId) await self.setOwner(userId);
		if (person && person.name.trim() === "") await store.rename(userId, name);
		return {
			userId,
			spaceId: await ports.ensurePersonalSpace({ personId: userId }),
		};
	};

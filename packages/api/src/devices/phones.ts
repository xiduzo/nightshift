import type { HostPhones, PhoneView } from "@nightshift/devices";
import type { PersonActor } from "@nightshift/engine";
import type { Notifications } from "@nightshift/notifications";
import { Refusal } from "@nightshift/refusal";

export async function phonesOf(
	notifications: Notifications,
	actor: PersonActor,
): Promise<PhoneView[]> {
	const targets = await notifications.targets.list(actor);
	return targets
		.filter((target) => target.kind === "expo")
		.map(({ id, name, platform, createdAt, lastSeenAt }) => ({
			id,
			name,
			platform,
			createdAt,
			lastSeenAt,
		}));
}

export async function removePhone(
	notifications: Notifications,
	actor: PersonActor,
	id: string,
): Promise<void> {
	const phones = await phonesOf(notifications, actor);
	if (!phones.some((phone) => phone.id === id)) {
		throw new Refusal(
			"not-found",
			"This phone is not in your list. Reload the page to see the list.",
		);
	}
	await notifications.targets.remove(actor, id);
}

export function hostPhones(notifications: Notifications): HostPhones {
	const asked = (personId: string): PersonActor => ({
		personId,
		door: "device-key",
	});
	return {
		list: (personId) => phonesOf(notifications, asked(personId)),
		remove: (personId, id) => removePhone(notifications, asked(personId), id),
	};
}

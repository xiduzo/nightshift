import type { HeaderItem } from "@/shared/header";

type SpaceList = {
	active: string | null;
	spaces: readonly { id: string; name: string }[];
};

export function spaceMenu(
	list: SpaceList,
	switching: string | null,
	switchTo: (spaceId: string) => void,
): Extract<HeaderItem, { kind: "menu" }> {
	const chosen = switching ?? list.active;
	const active = list.spaces.find((space) => space.id === chosen);
	return {
		kind: "menu",
		key: "space",
		label: active ? `Space, ${active.name}` : "Choose a Space",
		hint: "Chooses the Space this phone works in",
		sf: "square.stack.3d.up",
		title: active?.name ?? "Space",
		options: list.spaces.map((space) => ({
			value: space.id,
			label: space.name,
		})),
		value: active?.id ?? null,
		onChange: (spaceId) => {
			if (spaceId !== list.active) switchTo(spaceId);
		},
		disabled: switching !== null,
	};
}

import { kitList } from "@nightshift/flows";

const KITS = kitList();

export type KitChoice = { name: string; label: string; disabled: boolean };

export function kitChoices(folder: boolean, current: string): KitChoice[] {
	return KITS.map(({ name, needsFolder }) => {
		const off = !folder && needsFolder;
		return {
			name,
			label: off ? `${name} (needs a folder)` : name,
			disabled: off && name !== current,
		};
	});
}

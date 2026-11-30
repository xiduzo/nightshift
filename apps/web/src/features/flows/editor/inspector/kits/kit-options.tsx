import {
	NativeSelectOptGroup,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { useProjectFolder } from "../../project";
import { kitChoices } from "./kit-choices";

export function KitOptions({ current }: { current: string }) {
	const folder = useProjectFolder();
	return (
		<NativeSelectOptGroup label="Kits">
			{kitChoices(folder, current).map(({ name, label, disabled }) => (
				<NativeSelectOption key={name} value={name} disabled={disabled}>
					{label}
				</NativeSelectOption>
			))}
		</NativeSelectOptGroup>
	);
}

import { Badge } from "@nightshift/ui/components/badge";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SettingsView } from "@/shared/api";
import {
	MODEL_SIZE_LABELS,
	type ModelSize,
	modelSizeOf,
} from "@/shared/energy";
import { toastFailure } from "@/shared/failure";
import { settingsMutations, settingsQueries } from "../queries";

const BY_NAME = "by-name";

export function ModelSizeChip({
	model,
	known,
	settings,
}: {
	model: string;
	known: boolean;
	settings: SettingsView | undefined;
}) {
	const queryClient = useQueryClient();
	const sizes = settings?.values.modelSizes ?? {};
	const { size, yours } = modelSizeOf(model, sizes);
	const byName = modelSizeOf(model).size;
	const save = useMutation(
		settingsMutations.save({
			onSuccess: (view) =>
				queryClient.setQueryData(settingsQueries.get().queryKey, view),
			onError: toastFailure("Not saved"),
		}),
	);
	const pick = (value: string) => {
		const { [model]: _old, ...rest } = sizes;
		save.mutate({
			modelSizes:
				value === BY_NAME ? rest : { ...rest, [model]: value as ModelSize },
		});
	};
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				disabled={!settings || save.isPending}
				render={
					<Badge
						render={<button type="button" />}
						variant={known ? "outline" : "secondary"}
						className="cursor-pointer gap-1.5 font-mono"
					/>
				}
			>
				{model}
				<span
					className={
						size === null
							? "font-sans text-status-waiting"
							: "font-sans text-muted-foreground"
					}
				>
					{size === null ? "no size" : MODEL_SIZE_LABELS[size]}
					{yours ? " · yours" : ""}
				</span>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-56">
				<DropdownMenuGroup>
					<DropdownMenuLabel>Size for its energy estimate</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						value={yours && size ? size : BY_NAME}
						onValueChange={(value: string) => pick(value)}
					>
						<DropdownMenuRadioItem value={BY_NAME} closeOnClick>
							{byName === null
								? "By its name: no size"
								: `By its name: ${MODEL_SIZE_LABELS[byName]}`}
						</DropdownMenuRadioItem>
						<DropdownMenuSeparator />
						{(Object.keys(MODEL_SIZE_LABELS) as ModelSize[]).map((value) => (
							<DropdownMenuRadioItem key={value} value={value} closeOnClick>
								{MODEL_SIZE_LABELS[value]}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

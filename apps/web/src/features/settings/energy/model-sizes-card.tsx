import { Button } from "@nightshift/ui/components/button";
import { Input } from "@nightshift/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nightshift/ui/components/table";
import { useState } from "react";
import type { SettingsView } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { PageSection } from "@/shared/page";
import { useSaveSettings } from "../form";

type Sizes = SettingsView["values"]["modelSizes"];
type Size = Sizes[string];

const SIZES: readonly { value: Size; label: string }[] = [
	{ value: "large", label: "Large" },
	{ value: "mid", label: "Mid-size" },
	{ value: "small", label: "Small" },
];

function SizeSelect({
	value,
	label,
	onChange,
}: {
	value: Size;
	label: string;
	onChange: (size: Size) => void;
}) {
	return (
		<NativeSelect
			value={value}
			aria-label={label}
			className="w-32"
			onChange={(event) => onChange(event.target.value as Size)}
		>
			{SIZES.map((size) => (
				<NativeSelectOption key={size.value} value={size.value}>
					{size.label}
				</NativeSelectOption>
			))}
		</NativeSelect>
	);
}

export function ModelSizesCard({ data }: { data: SettingsView }) {
	const sizes = data.values.modelSizes;
	const save = useSaveSettings();
	const [model, setModel] = useState("");
	const [size, setSize] = useState<Size>("mid");
	const name = model.trim();
	const store = (next: Sizes) =>
		save.mutate({ modelSizes: next }, { onError: toastFailure("Not saved") });
	const rows = Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b));

	return (
		<PageSection
			title="Size of a model"
			description="Night Shift picks the size from the model name. Set it here when the name says nothing, or when it picks wrong."
		>
			<div className="flex flex-col gap-3">
				{rows.length > 0 ? (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Model</TableHead>
								<TableHead className="w-36">Size</TableHead>
								<TableHead className="w-24" />
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map(([named, current]) => (
								<TableRow key={named}>
									<TableCell className="font-mono text-xs">{named}</TableCell>
									<TableCell>
										<SizeSelect
											value={current}
											label={`Size of ${named}`}
											onChange={(next) => store({ ...sizes, [named]: next })}
										/>
									</TableCell>
									<TableCell className="text-right">
										<Button
											variant="ghost"
											size="sm"
											disabled={save.isPending}
											onClick={() => {
												const { [named]: _gone, ...rest } = sizes;
												store(rest);
											}}
										>
											Remove
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				) : null}
				<form
					className="flex flex-wrap items-center gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						if (name === "") return;
						save.mutate(
							{ modelSizes: { ...sizes, [name]: size } },
							{
								onSuccess: () => setModel(""),
								onError: toastFailure("Not saved"),
							},
						);
					}}
				>
					<Input
						value={model}
						placeholder="Model name, for example llama3.2"
						aria-label="Model name"
						className="min-w-48 flex-1 font-mono"
						onChange={(event) => setModel(event.target.value)}
					/>
					<SizeSelect value={size} label="Size" onChange={setSize} />
					<Button
						type="submit"
						size="sm"
						disabled={name === "" || save.isPending}
					>
						Set size
					</Button>
				</form>
			</div>
		</PageSection>
	);
}

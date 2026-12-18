import { Button } from "@nightshift/ui/components/button";
import { Input } from "@nightshift/ui/components/input";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

export function Pairs({
	label,
	pairs,
	onChange,
	keyPlaceholder,
	valuePlaceholder,
	fixedKeys,
}: {
	label: string;
	pairs: Readonly<Record<string, string>>;
	onChange: ((pairs: Record<string, string>) => void) | undefined;
	keyPlaceholder: string;
	valuePlaceholder: string;
	fixedKeys?: boolean;
}) {
	const [name, setName] = useState("");
	const entries = Object.entries(pairs);
	const set = (key: string, value: string) =>
		onChange?.({ ...pairs, [key]: value });
	return (
		<div className="flex flex-col gap-1.5">
			{entries.length === 0 ? (
				<p className="text-xs text-muted-foreground">
					No {label.toLowerCase()} yet.
				</p>
			) : null}
			{entries.map(([key, value]) => (
				<div key={key} className="flex items-center gap-2">
					<span className="w-28 shrink-0 truncate font-mono text-xs">
						{key}
					</span>
					<Input
						aria-label={`${label}: ${key}`}
						value={value}
						readOnly={!onChange}
						placeholder={valuePlaceholder}
						onChange={(event) => set(key, event.target.value)}
						className="h-7 font-mono text-xs"
					/>
					{onChange && !fixedKeys ? (
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label={`Remove ${key}`}
							onClick={() => {
								const { [key]: _gone, ...rest } = pairs;
								onChange(rest);
							}}
						>
							<XIcon />
						</Button>
					) : null}
				</div>
			))}
			{onChange && !fixedKeys ? (
				<div className="flex items-center gap-2">
					<Input
						aria-label={`New ${label.toLowerCase()} name`}
						value={name}
						placeholder={keyPlaceholder}
						onChange={(event) => setName(event.target.value)}
						className="h-7 w-28 font-mono text-xs"
					/>
					<Button
						variant="ghost"
						size="sm"
						disabled={!name.trim() || name.trim() in pairs}
						onClick={() => {
							set(name.trim(), "");
							setName("");
						}}
					>
						<PlusIcon data-icon="inline-start" />
						Add
					</Button>
				</div>
			) : null}
		</div>
	);
}

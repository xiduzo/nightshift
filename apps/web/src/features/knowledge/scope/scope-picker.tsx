import { type NoteScope, scopeKnown, scopeWords } from "@nightshift/client";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import type { ScopeFlows } from "./use-scope-flows";

const NONE = "";
const PROJECT = "/project";

export function ScopePicker({
	value,
	onChange,
	scopeFlows,
	emptyLabel,
	keepEmpty = false,
	disabled = false,
}: {
	value: NoteScope | null;
	onChange: (scope: NoteScope | null) => void;
	scopeFlows: ScopeFlows;
	emptyLabel: string;
	keepEmpty?: boolean;
	disabled?: boolean;
}) {
	const { flows, places } = scopeFlows;
	const shown = value && scopeKnown(value, flows) ? value : null;
	const flow = shown && shown.kind !== "project" ? shown.flow : null;
	const steps = places.find((place) => place.flow === flow)?.steps ?? [];
	const step = shown?.kind === "node" ? shown.node : NONE;
	const extra =
		shown?.kind === "node" && !steps.some((each) => each.node === shown.node)
			? shown
			: null;
	return (
		<div className="flex flex-wrap items-center gap-2">
			<NativeSelect
				size="sm"
				aria-label="Where the note applies"
				disabled={disabled}
				value={shown === null ? NONE : (flow ?? PROJECT)}
				onChange={(event) => {
					const picked = event.target.value;
					onChange(
						picked === NONE
							? null
							: picked === PROJECT
								? { kind: "project" }
								: { kind: "flow", flow: picked },
					);
				}}
			>
				{shown === null || keepEmpty ? (
					<NativeSelectOption value={NONE}>{emptyLabel}</NativeSelectOption>
				) : null}
				<NativeSelectOption value={PROJECT}>
					{scopeWords({ kind: "project" }, flows)}
				</NativeSelectOption>
				{places.map((place) => (
					<NativeSelectOption key={place.flow} value={place.flow}>
						{scopeWords({ kind: "flow", flow: place.flow }, flows)}
					</NativeSelectOption>
				))}
				{flow !== null && !places.some((place) => place.flow === flow) ? (
					<NativeSelectOption value={flow}>
						{scopeWords({ kind: "flow", flow }, flows)}
					</NativeSelectOption>
				) : null}
			</NativeSelect>
			{flow !== null && (steps.length > 0 || extra) ? (
				<NativeSelect
					size="sm"
					aria-label="Which step of the flow"
					disabled={disabled}
					value={step}
					onChange={(event) => {
						const node = event.target.value;
						onChange(
							node === NONE
								? { kind: "flow", flow }
								: { kind: "node", flow, node },
						);
					}}
				>
					<NativeSelectOption value={NONE}>Every step</NativeSelectOption>
					{steps.map((each) => (
						<NativeSelectOption key={each.node} value={each.node}>
							{each.label}
						</NativeSelectOption>
					))}
					{extra ? (
						<NativeSelectOption value={extra.node}>
							{scopeWords(extra, flows)}
						</NativeSelectOption>
					) : null}
				</NativeSelect>
			) : null}
		</div>
	);
}

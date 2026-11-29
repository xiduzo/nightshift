import { type NoteScope, scopeKnown, scopeWords } from "@nightshift/client";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import type { ScopeFlows } from "./use-scope-flows";

/** The value of the choice that is no flow and no step. */
const NONE = "";
/** The value of the whole project, which no flow can have as its name. */
const PROJECT = "/project";

/**
 * Where a note applies: the whole project or one flow, and for a flow
 * every step or one step. Null: nothing chosen yet. A flow or a step the
 * project no longer has shows as nothing chosen, so the person must choose.
 */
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
	/** What the first choice says while nothing is chosen. */
	emptyLabel: string;
	/** The first choice stays after the person chose: they can go back to nothing chosen. */
	keepEmpty?: boolean;
	disabled?: boolean;
}) {
	const { flows, places } = scopeFlows;
	const shown = value && scopeKnown(value, flows) ? value : null;
	const flow = shown && shown.kind !== "project" ? shown.flow : null;
	const steps = places.find((place) => place.flow === flow)?.steps ?? [];
	const step = shown?.kind === "node" ? shown.node : NONE;
	// A step that is no Agent step is not in the list: it still shows as chosen.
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

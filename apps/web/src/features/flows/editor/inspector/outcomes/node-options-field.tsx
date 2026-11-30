import {
	type NodeOption,
	nodeOptions,
	type OptionNode,
	withOptions,
} from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import type { ReactNode } from "react";
import { InspectorSection, withOptional } from "../form";
import { OptionsEditor } from "./options-editor";

const OPTION_TITLES = {
	option: "Options",
	outcome: "Outcomes",
	exit: "Exit codes",
} as const;

const OPTION_TABS = {
	option: "work",
	outcome: "results",
	exit: "results",
} as const;

export function NodeOptionsField<T extends OptionNode>({
	id,
	kind,
	node,
	min,
	hint,
	rules = false,
	impacts = false,
	rulePlaceholder,
	lead,
	onChange,
	onRenameOutcome,
	onRemoveOutcome,
	onCode,
	addControl,
	children,
}: {
	id: string;
	kind: keyof typeof OPTION_TITLES;
	node: T;
	min: number;
	hint: string;
	rules?: boolean;
	impacts?: boolean;
	rulePlaceholder?: string;
	lead?: ReactNode;
	onChange: (change: (node: T) => T) => void;
	onRenameOutcome: (index: number, name: string) => string | null;
	onRemoveOutcome: (index: number) => void;
	onCode?: (index: number, code: NodeOption["code"]) => void;
	addControl?: ReactNode;
	children?: ReactNode;
}) {
	const options = nodeOptions(node);
	const change = (edit: (options: NodeOption[]) => NodeOption[]) =>
		onChange((current) => withOptions(current, edit(nodeOptions(current))));
	const changeOne = (index: number, edit: (option: NodeOption) => NodeOption) =>
		change((list) =>
			list.map((option, at) => (at === index ? edit(option) : option)),
		);

	return (
		<InspectorSection
			title={OPTION_TITLES[kind]}
			tab={OPTION_TABS[kind]}
			aside={
				<Badge variant="secondary" className="tabular-nums">
					{options.length}
				</Badge>
			}
			className="gap-3"
		>
			{lead}
			<p id={`${id}-hint`} className="text-xs text-muted-foreground">
				{hint}
			</p>
			<OptionsEditor
				kind={kind}
				options={options}
				min={min}
				describedBy={`${id}-hint`}
				onRename={onRenameOutcome}
				onRemove={onRemoveOutcome}
				onDescribe={(index, description) =>
					changeOne(index, (option) =>
						withOptional(option, "description", description),
					)
				}
				onRule={
					rules
						? (index, when) =>
								changeOne(index, (option) => withOptional(option, "when", when))
						: undefined
				}
				onImpact={
					impacts
						? (index, impact) =>
								changeOne(index, (option) =>
									withOptional(option, "impact", impact),
								)
						: undefined
				}
				rulePlaceholder={rulePlaceholder}
				onCode={onCode}
				onColor={(index, color) =>
					changeOne(index, (option) => withOptional(option, "color", color))
				}
				onAdd={(option) => change((list) => [...list, option])}
				addControl={addControl}
				onMove={(from, to) =>
					change((list) => {
						const next = list.slice();
						const [moved] = next.splice(from, 1);
						if (moved) next.splice(to, 0, moved);
						return next;
					})
				}
			/>
			{children}
		</InspectorSection>
	);
}

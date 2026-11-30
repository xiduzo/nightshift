import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldTitle,
} from "@nightshift/ui/components/field";
import {
	RadioGroup,
	RadioGroupItem,
} from "@nightshift/ui/components/radio-group";
import { useMutation } from "@tanstack/react-query";
import { useId } from "react";
import { toast } from "sonner";
import type { Knowledge } from "@/shared/api";
import { toastFailure } from "@/shared/failure";
import { PageSection } from "@/shared/page";
import { useKnowledge } from "../layout";
import { knowledgeMutations } from "../queries";

type LearningMode = Knowledge["learningMode"];

const LEARNING_MODES: readonly {
	mode: LearningMode;
	name: string;
	does: string;
}[] = [
	{
		mode: "auto",
		name: "Automatic",
		does: "Night Shift tries each note in the next runs, and asks you only about the exceptions.",
	},
	{
		mode: "ask",
		name: "Ask me",
		does: "Each note waits on the Knowledge page until you keep or delete it.",
	},
	{ mode: "off", name: "Off", does: "Night Shift learns nothing from runs." },
];

export function LearningModeSetting() {
	const { projectId, knowledge } = useKnowledge();
	const id = useId();
	const set = useMutation(
		knowledgeMutations.setLearningMode({
			onError: toastFailure("The change was not saved"),
		}),
	);
	const chosen = set.isPending
		? (set.variables?.mode ?? knowledge.learningMode)
		: knowledge.learningMode;
	return (
		<PageSection
			title="How Night Shift learns"
			description="Night Shift learns from a run that needed a fix or your answer. Your choice holds for every computer of the Space."
		>
			<RadioGroup
				aria-label="How Night Shift learns"
				value={chosen}
				disabled={!knowledge.can.startRuns || set.isPending}
				onValueChange={(value) => {
					const next = LEARNING_MODES.find((each) => each.mode === value);
					if (!next || next.mode === chosen) return;
					const hadTrials = knowledge.learningMode === "auto";
					set.mutate(
						{ projectId, mode: next.mode },
						{
							onSuccess: () => {
								if (hadTrials) {
									toast.success("Saved. The notes on trial now wait for you.");
								}
							},
						},
					);
				}}
				className="grid w-full gap-2"
			>
				{LEARNING_MODES.map(({ mode, name, does }) => (
					<FieldLabel key={mode} htmlFor={`${id}-${mode}`}>
						<Field orientation="horizontal">
							<FieldContent>
								<FieldTitle>{name}</FieldTitle>
								<FieldDescription>{does}</FieldDescription>
							</FieldContent>
							<RadioGroupItem value={mode} id={`${id}-${mode}`} />
						</Field>
					</FieldLabel>
				))}
			</RadioGroup>
		</PageSection>
	);
}

import { Button } from "@nightshift/ui/components/button";
import { TriangleAlertIcon } from "lucide-react";
import type { RunDetail } from "@/shared/api";
import { NoteRow } from "./topic";

export function NotesList({
	warnings,
	onShowStep,
}: {
	warnings: RunDetail["warnings"];
	onShowStep: (stepId: string) => void;
}) {
	return warnings.map((warning, index) => (
		<NoteRow
			key={`${warning.stepId}-${warning.at}-${index}`}
			icon={TriangleAlertIcon}
			title={
				warning.nodeId ? (
					<span className="font-mono">{warning.nodeId}</span>
				) : (
					"This run"
				)
			}
			action={
				warning.stepId ? (
					<Button
						variant="link"
						size="xs"
						className="h-auto px-0"
						onClick={() => onShowStep(warning.stepId as string)}
					>
						Show step
					</Button>
				) : undefined
			}
		>
			{warning.message}
		</NoteRow>
	));
}

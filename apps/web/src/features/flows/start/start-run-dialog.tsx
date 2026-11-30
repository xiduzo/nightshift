import type { FlowInputDef } from "@nightshift/flows";
import { Dialog, DialogContent } from "@nightshift/ui/components/dialog";
import type { StartTest } from "./start-run-form";
import { StartRunForm } from "./start-run-form";

export function StartRunDialog({
	open,
	onOpenChange,
	projectId,
	flowName,
	inputs = [],
	test,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	projectId: string;
	flowName: string;
	inputs?: FlowInputDef[];
	test?: StartTest;
}) {
	const wide = inputs.length > 0 || test !== undefined;
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				className={
					wide
						? "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg md:max-w-3xl lg:max-w-5xl xl:max-w-6xl"
						: "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
				}
			>
				{open ? (
					<StartRunForm
						projectId={projectId}
						flowName={flowName}
						inputs={inputs}
						onStarted={() => onOpenChange(false)}
						test={test}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

import type { Schedule } from "@nightshift/flows";
import { Dialog, DialogContent } from "@nightshift/ui/components/dialog";
import { ScheduleForm } from "./schedule-form";

export function ScheduleDialog({
	open,
	onOpenChange,
	projectId,
	schedule,
	flow,
	takenIds,
	mayChange,
	saving,
	onSave,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	projectId: string;
	schedule: Schedule | null;
	flow?: string;
	takenIds: readonly string[];
	mayChange: boolean;
	saving: boolean;
	onSave: (schedule: Schedule) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg md:max-w-4xl lg:max-w-5xl xl:max-w-6xl">
				{open ? (
					<ScheduleForm
						projectId={projectId}
						schedule={schedule}
						flow={flow}
						takenIds={takenIds}
						mayChange={mayChange}
						saving={saving}
						onSave={onSave}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

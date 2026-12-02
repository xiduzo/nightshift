import type { SettingsView } from "@/shared/api";
import { PageSection, SettingRows } from "@/shared/page";
import {
	CardForm,
	ResetSection,
	SaveErrorRow,
	SwitchSetting,
	TextSetting,
	useSettingsForm,
	useToggleSetting,
} from "../form";

const CLEANUP_KEYS = ["cleanUpAfterDays", "runsToKeepPerFlow"] as const;

export function CleanupCard({ data }: { data: SettingsView }) {
	const form = useSettingsForm(data, CLEANUP_KEYS, {
		title: "Cleanup",
		switches: ["cleanUpRuns"],
	});
	const toggle = useToggleSetting("Cleanup");

	return (
		<PageSection
			title="Cleanup"
			description="Remove what old runs leave on this computer."
			actions={<ResetSection form={form} />}
		>
			<CardForm form={form}>
				<SettingRows>
					<SwitchSetting
						label="Clean up old runs"
						description="A day after a run ends, Night Shift removes its copy of the project and its branches. Branches on the remote stay. Work saved nowhere else stays hidden for 30 days, then goes."
						checked={data.values.cleanUpRuns}
						disabled={toggle.isPending}
						onCheckedChange={(checked) =>
							toggle.mutate({ cleanUpRuns: checked })
						}
					/>
					<TextSetting
						form={form}
						settingKey="cleanUpAfterDays"
						label="Clean up after"
						unit="days"
						description="How long the files of a run without a project folder stay after the run ends."
						inputMode="numeric"
					/>
					<TextSetting
						form={form}
						settingKey="runsToKeepPerFlow"
						label="Runs to keep per flow"
						unit="runs"
						description="Night Shift keeps every run of the last 180 days. Of older runs, it keeps this many of each flow and removes the rest."
						inputMode="numeric"
					/>
					<SaveErrorRow error={form.saveError} />
				</SettingRows>
			</CardForm>
		</PageSection>
	);
}

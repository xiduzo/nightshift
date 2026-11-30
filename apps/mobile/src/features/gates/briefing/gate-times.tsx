import {
	gateParts,
	gateRun,
	type OpenGate,
	plainText,
	type RunDetail,
	waitedText,
} from "@nightshift/client";
import { AlarmClock, CircleAlert } from "lucide-react-native";

import { useClock } from "@/shared/clock";
import {
	NativeSection,
	NativeTextRow,
	NativeTitleRow,
} from "@/shared/native-list";
import { useThemeColors } from "@/shared/theme";
import { StepTrail, trailItemOf } from "@/shared/trail";
import { urgentText } from "./gate-view";

function statusText(
	{ sent, answerable }: { sent: boolean; answerable: boolean },
	waited: string,
): string {
	if (sent) return "Answered";
	return answerable ? `Needs you · ${waited}` : `Waiting ${waited}`;
}

export function GateHead({
	gate,
	manySpaces,
	sent,
	answerable,
	flowAndStep = true,
}: {
	gate: OpenGate;
	manySpaces: boolean;
	sent: boolean;
	answerable: boolean;
	flowAndStep?: boolean;
}) {
	const now = useClock();
	const { headline } = gateParts(gate.question);
	const where = [
		manySpaces ? gate.spaceName : null,
		gate.projectName,
		gate.runTitle,
	]
		.filter(Boolean)
		.join(" › ");
	const caption = [
		statusText({ sent, answerable }, waitedText(now - gate.openedAt)),
		...(flowAndStep ? [gateRun(gate).flow, `Step ${gate.nodeId}`] : []),
	].join(" · ");
	return (
		<NativeSection>
			<NativeTitleRow
				overline={where}
				title={plainText(headline)}
				caption={caption}
			/>
		</NativeSection>
	);
}

export function RunSteps({
	run,
	labels,
}: {
	run: RunDetail;
	labels: ReadonlyMap<string, string>;
}) {
	const now = useClock();
	return (
		<StepTrail
			items={run.steps
				.filter((step) => step.scope === null)
				.map((step) =>
					trailItemOf(step, { labels, runStatus: run.status, now }),
				)}
		/>
	);
}

export function GateUrgent({
	gate,
}: {
	gate: Pick<OpenGate, "deadline" | "urgency" | "form">;
}) {
	const now = useClock();
	const { colors } = useThemeColors();
	const text = urgentText(gate, now);
	if (!text) return null;
	return (
		<NativeSection>
			<NativeTextRow
				icon={
					gate.deadline
						? { sf: "alarm", lucide: AlarmClock }
						: { sf: "exclamationmark.circle", lucide: CircleAlert }
				}
				iconColor={colors.destructive}
				text={`**${text.title}**`}
				note={text.description}
			/>
		</NativeSection>
	);
}

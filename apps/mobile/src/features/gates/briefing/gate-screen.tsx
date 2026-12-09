import { gateRefusalText, type OpenGate } from "@nightshift/client";
import { Button } from "@nightshift/ui-native/components/ui/button";
import { Skeleton } from "@nightshift/ui-native/components/ui/skeleton";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { CircleCheck } from "lucide-react-native";
import { useState } from "react";

import { useHost } from "@/features/access";
import { EmptyState } from "@/shared/empty";
import { ErrorAlert } from "@/shared/feedback";
import { Screen } from "@/shared/page";
import { useWhileFocused } from "@/shared/refresh";
import type { GoneRefusal } from "../answer";
import { useInbox } from "../inbox";
import { GateBriefing } from "./gate-briefing";
import { gateScreenView } from "./opening";
import { useOpeningRead } from "./use-opening-read";

export function GateAnswerScreen() {
	const { state } = useHost();
	if (state.status === "loading") return <Screen>{null}</Screen>;
	if (state.status === "signed-out") return <Redirect href="/connect" />;
	return <GateAnswer />;
}

function GateAnswer() {
	const { runId, stepId } = useLocalSearchParams<{
		runId: string;
		stepId: string;
	}>();
	const inbox = useInbox(useWhileFocused().subscribed);
	const [gone, setGone] = useState<GoneRefusal | null>(null);
	const [sent, setSent] = useState<OpenGate | null>(null);
	const holds = (open: readonly OpenGate[]) =>
		open.some((one) => one.runId === runId && one.stepId === stepId);
	const listed =
		inbox.data?.find(
			(open) => open.runId === runId && open.stepId === stepId,
		) ?? null;
	const { opening, readAgain } = useOpeningRead(inbox, listed !== null, holds);
	const gate = listed ?? sent;
	const view = gateScreenView({ found: gate !== null, opening });

	if (gone) return <ClosedGate {...gateRefusalText(gone)} />;
	if (gate) {
		return (
			<GateBriefing
				key={`${gate.runId}:${gate.stepId}`}
				gate={gate}
				inbox={inbox.data ?? []}
				onRefresh={() => inbox.refetch()}
				onSent={() => setSent(gate)}
				onGone={setGone}
				onBack={() => setSent(null)}
			/>
		);
	}
	if (view === "closed") {
		return (
			<ClosedGate
				title="This Gate does not wait anymore"
				description="Someone answered it, or its run ended."
			/>
		);
	}
	return (
		<Screen onRefresh={readAgain}>
			{view === "failed" ? (
				<ErrorAlert
					title="The Gate did not load"
					message="Check that this phone is online. Then try again."
					onRetry={() => void readAgain()}
				/>
			) : (
				<>
					<Skeleton className="h-5 w-1/2" />
					<Skeleton className="h-16 w-full" />
					<Skeleton className="h-8 w-2/3 rounded-full" />
					<Skeleton className="h-32 w-full rounded-xl" />
					<Skeleton className="h-24 w-full rounded-xl" />
				</>
			)}
		</Screen>
	);
}

function ClosedGate({
	title,
	description,
}: {
	title: string;
	description: string;
}) {
	return (
		<Screen>
			<EmptyState icon={CircleCheck} title={title} description={description}>
				<Button
					size="lg"
					onPress={() => router.dismissTo("/")}
					className="h-auto min-h-11 py-2"
				>
					<Text>Back to Needs you</Text>
				</Button>
			</EmptyState>
		</Screen>
	);
}

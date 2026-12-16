import { type HoldPreview, useRunActed } from "@nightshift/client";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LeafIcon, PlayIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/shared/api";
import {
	ForecastLine,
	ForecastPanel,
	shareAt,
	useGridCountry,
} from "@/shared/energy";
import { formatTime, nextOccurrence, useNow } from "@/shared/format";
import { runMutations, runQueries } from "../queries";

const DEFAULT_START_BY = "07:00";
const MIN_WAIT_MINUTES = 15;
const MINUTE_MS = 60_000;

export function useHeldStart({
	enabled,
	stopAt,
	onStarted,
	onError,
}: {
	enabled: boolean;
	stopAt?: number;
	onStarted: () => void;
	onError?: (error: Error) => void;
}) {
	const navigate = useNavigate();
	const runActed = useRunActed({ orpc });
	const now = useNow(60_000);
	const [startBy, setStartBy] = useState<string | null>(DEFAULT_START_BY);
	const by = startBy === null ? null : nextOccurrence(startBy, now);
	const waitMinutes =
		by === null
			? null
			: Math.max(MIN_WAIT_MINUTES, Math.round((by - now) / MINUTE_MS));
	const waits = enabled && waitMinutes !== null;
	const preview = useQuery({
		...runQueries.holdPreview({
			waitMinutes: waitMinutes ?? 60,
			...(stopAt === undefined ? {} : { stopAt }),
		}),
		enabled: waits,
	});
	const waitsFor =
		waits && preview.data?.pick && !preview.data.pick.now
			? preview.data.pick.at
			: null;
	const hold = useMutation(
		runMutations.hold({
			onSuccess: (result) => {
				onStarted();
				if (result.kind === "run") {
					runActed(result.runId);
					void navigate({
						to: "/runs/$runId",
						params: { runId: result.runId },
					});
					return;
				}
				toast.success("Waits for a cleaner hour", {
					description: `Starts about ${formatTime(result.held.startAt)}. You can start it sooner from Runs.`,
				});
			},
			...(onError ? { onError } : {}),
		}),
	);
	return {
		startBy,
		setStartBy,
		startByInvalid: enabled && startBy !== null && by === null,
		waits,
		waitMinutes: waitMinutes ?? 0,
		now,
		preview: waits && preview.isSuccess ? preview.data : null,
		startLabel:
			waitsFor === null ? null : `Start about ${formatTime(waitsFor)}`,
		waitsFor,
		hold,
	};
}

type HeldStartForm = ReturnType<typeof useHeldStart>;

export function HeldStartField({
	id,
	held,
}: {
	id: string;
	held: HeldStartForm;
}) {
	const country = useGridCountry();
	const cleaner = held.startBy !== null;
	const nowShare = held.preview ? shareAt(held.preview, held.now) : null;
	return (
		<Field data-invalid={held.startByInvalid || undefined}>
			<FieldLabel>When it starts</FieldLabel>
			<ToggleGroup
				variant="outline"
				spacing={0}
				aria-label="When it starts"
				className="w-full"
				value={[cleaner ? "cleaner" : "now"]}
				onValueChange={(next) => {
					if (next[0] === "now") held.setStartBy(null);
					if (next[0] === "cleaner") held.setStartBy(DEFAULT_START_BY);
				}}
			>
				<ToggleGroupItem value="now" className="flex-1">
					<PlayIcon data-icon="inline-start" />
					Now
				</ToggleGroupItem>
				<ToggleGroupItem value="cleaner" className="flex-1">
					<LeafIcon data-icon="inline-start" />
					In a cleaner hour
				</ToggleGroupItem>
			</ToggleGroup>
			{cleaner ? (
				<>
					<Field data-invalid={held.startByInvalid || undefined}>
						<FieldLabel htmlFor={`${id}-start-by`}>Start by</FieldLabel>
						<Input
							id={`${id}-start-by`}
							type="time"
							value={held.startBy ?? ""}
							aria-invalid={held.startByInvalid}
							className="w-full font-mono tabular-nums"
							onChange={(event) => held.setStartBy(event.target.value)}
						/>
					</Field>
					<ForecastPanel
						title={`Next 24 hours${country ? ` · ${country}` : ""}`}
						preview={held.preview}
					>
						<HeldLine pick={held.preview?.pick ?? null} nowShare={nowShare} />
					</ForecastPanel>
					{held.startByInvalid ? (
						<FieldDescription className="text-destructive">
							Enter a time, for example 07:00.
						</FieldDescription>
					) : null}
				</>
			) : null}
		</Field>
	);
}

function HeldLine({
	pick,
	nowShare,
}: {
	pick: HoldPreview["pick"];
	nowShare: number | null;
}) {
	if (pick === null) {
		return (
			<FieldDescription>
				No grid forecast for this computer now. The run starts now.
			</FieldDescription>
		);
	}
	if (pick.now) {
		return (
			<ForecastLine>
				This hour has the most sun and wind forecast. The run starts now.
			</ForecastLine>
		);
	}
	return (
		<>
			<ForecastLine>
				Starts about {formatTime(pick.at)} · {Math.round(pick.share)}% sun and
				wind{nowShare === null ? "" : ` · now ${nowShare}%`}. You can start it
				sooner from Runs.
			</ForecastLine>
		</>
	);
}

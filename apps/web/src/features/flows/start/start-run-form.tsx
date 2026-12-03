import {
	filledInputs,
	inputProblem,
	missingInputs,
	useRunActed,
	waitedText,
} from "@nightshift/client";
import type { FlowInputDef } from "@nightshift/flows";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { Button } from "@nightshift/ui/components/button";
import {
	DialogClose,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@nightshift/ui/components/dialog";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@nightshift/ui/components/select";
import { Spinner } from "@nightshift/ui/components/spinner";
import { Switch } from "@nightshift/ui/components/switch";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FlaskConicalIcon, HistoryIcon, PlayIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { useHasFolder } from "@/features/projects";
import {
	heldStartQueries,
	runMutations,
	runQueries,
} from "@/features/runs/flows-port";
import { orpc } from "@/shared/api";
import { CleanerWaitField, ForecastBars } from "@/shared/energy";
import { toastFailure } from "@/shared/failure";
import {
	dayWord,
	formatDayTime,
	formatTime,
	nextOccurrence,
	useNow,
} from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { outcomeLabel } from "../canvas";
import { markCount, marksText, type TestMarks, testRequest } from "../test-run";
import { StartFromField } from "./base-ref-combobox";
import { FlowInputFields } from "./flow-input-fields";
import { placementDescription } from "./placement-words";
import type { InputValues } from "./stored-start";
import {
	readStoredInputs,
	readStoredStop,
	writeStoredInputs,
	writeStoredStop,
} from "./stored-start";

const AUTOMATIC = "__automatic__";

function typedInputs(inputs: FlowInputDef[], values: InputValues): InputValues {
	const typed: InputValues = {};
	for (const { name } of inputs) {
		const text = values[name]?.trim() ?? "";
		if (text !== "") typed[name] = text;
	}
	return typed;
}

export type StartTest = {
	marks: TestMarks;
	skippedGates: readonly string[];
	onStarted: (runId: string) => void;
};

export function StartRunForm({
	projectId,
	flowName,
	inputs,
	onStarted,
	picker,
	test,
}: {
	projectId: string;
	flowName: string;
	inputs: FlowInputDef[];
	onStarted: () => void;
	picker?: ReactNode;
	test?: StartTest;
}) {
	const id = useId();
	const navigate = useNavigate();
	const runActed = useRunActed({ orpc });
	const [stop, setStop] = useState(readStoredStop);
	const [lastValues] = useState(() =>
		readStoredInputs(projectId, flowName, inputs),
	);
	const [values, setValues] = useState<InputValues>({});
	const canReuse =
		Object.keys(lastValues).length > 0 &&
		inputs.some(
			({ name }) => (values[name] ?? "") !== (lastValues[name] ?? ""),
		);
	const [baseRef, setBaseRef] = useState("");
	const [usesMarks, setUsesMarks] = useState(true);
	const testing = test !== undefined && usesMarks;
	const withFolder = useHasFolder(projectId);
	const placements = useQuery(runQueries.placements(projectId));
	const [chosenDevice, setChosenDevice] = useState<string>(AUTOMATIC);
	const devices = placements.data ?? [];
	const device = devices.find((d) => d.deviceId === chosenDevice);
	const askDevice = devices.length > 1 || devices[0]?.thisDevice === false;
	const noDevice = placements.isSuccess && devices.length === 0;
	const now = useNow(15_000);
	const [wait, setWait] = useState("");
	const waits = wait !== "" && !testing;

	const stopAt = stop.on ? nextOccurrence(stop.time, now) : null;
	const preview = useQuery({
		...heldStartQueries.preview({
			waitMinutes: Number(wait || 60),
			...(stopAt === null ? {} : { stopAt }),
		}),
		enabled: waits,
	});
	const waitsFor =
		waits && preview.data?.pick && !preview.data.pick.now
			? preview.data.pick.at
			: null;
	const missing = missingInputs(inputs, values);
	const badInputs = inputs.filter(
		(input) => inputProblem(input, values[input.name]) !== null,
	);
	const stopInvalid = stop.on && stopAt === null;
	const invalid =
		stopInvalid || missing.length > 0 || badInputs.length > 0 || noDevice;

	const startRun = useMutation(
		runMutations.start({
			onSuccess: (run, start) => {
				onStarted();
				runActed(run.id);
				const open = () =>
					void navigate({ to: "/runs/$runId", params: { runId: run.id } });
				if ("test" in start && start.test !== undefined) {
					test?.onStarted(run.id);
					toast.success("Test run started", {
						action: { label: "Open the run", onClick: open },
					});
					return;
				}
				open();
			},
			onError: toastFailure("Could not start"),
		}),
	);

	const holdRun = useMutation(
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
			onError: toastFailure("Could not start"),
		}),
	);
	const pending = startRun.isPending || holdRun.isPending;

	const start = () => {
		if (invalid || pending) return;
		writeStoredStop(stop);
		const filled = filledInputs(inputs, values);
		if (inputs.length > 0)
			writeStoredInputs(projectId, flowName, typedInputs(inputs, values));
		const ref = withFolder ? baseRef.trim() : "";
		const at = stop.on ? nextOccurrence(stop.time) : null;
		const marks = testing ? testRequest(test.marks) : undefined;
		const request = {
			projectId,
			flowName,
			...(Object.keys(filled).length === 0 ? {} : { inputs: filled }),
			...(ref === "" ? {} : { baseRef: ref }),
			...(at === null ? {} : { stopAt: at }),
			...(device ? { deviceId: device.deviceId } : {}),
		};
		if (waits) {
			holdRun.mutate({ start: request, waitMinutes: Number(wait) });
			return;
		}
		startRun.mutate({ ...request, ...(marks ? { test: marks } : {}) });
	};

	return (
		<form
			className="contents"
			onSubmit={(event) => {
				event.preventDefault();
				start();
			}}
		>
			{picker ? null : (
				<DialogHeader>
					<DialogTitle>
						{testing ? "Test" : "Run"}{" "}
						<span className="font-mono">{flowName}</span>
					</DialogTitle>
					<DialogDescription>
						{withFolder
							? "The run works on a new branch in its own copy of the project. You can stop it at any time."
							: "You can stop the run at any time."}
					</DialogDescription>
				</DialogHeader>
			)}

			<SplitFields
				split={picker !== undefined || inputs.length > 0 || test !== undefined}
				main={
					<>
						{picker}
						{test ? (
							<div className="flex flex-col gap-3">
								<Field orientation="horizontal">
									<Switch
										id={`${id}-test`}
										checked={usesMarks}
										onCheckedChange={setUsesMarks}
									/>
									<FieldLabel htmlFor={`${id}-test`}>
										Use pins and skips
									</FieldLabel>
								</Field>
								{usesMarks ? <TestAlert test={test} /> : null}
							</div>
						) : null}
						<FlowInputFields
							idPrefix={id}
							inputs={inputs}
							values={values}
							onChange={setValues}
						/>
					</>
				}
				settings={
					<>
						{askDevice || noDevice ? (
							<Field data-invalid={noDevice || undefined}>
								<FieldLabel htmlFor={`${id}-device`}>Device</FieldLabel>
								<Select
									items={[
										{ value: AUTOMATIC, label: "Automatic" },
										...devices.map((d) => ({
											value: d.deviceId,
											label: placementLabel(d),
										})),
									]}
									value={device?.deviceId ?? AUTOMATIC}
									onValueChange={(value) => {
										if (value) setChosenDevice(value);
									}}
									disabled={noDevice}
								>
									<SelectTrigger
										id={`${id}-device`}
										className="w-full"
										aria-describedby={`${id}-device-hint`}
									>
										<SelectValue placeholder="No device" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={AUTOMATIC}>Automatic</SelectItem>
										{[
											{
												label: "Your devices",
												list: devices.filter((d) => d.offers === undefined),
											},
											{
												label: "Offered to this Space",
												list: devices.filter((d) => d.offers !== undefined),
											},
										].map((group) =>
											group.list.length === 0 ? null : (
												<SelectGroup key={group.label}>
													<SelectLabel>{group.label}</SelectLabel>
													{group.list.map((d) => (
														<SelectItem key={d.deviceId} value={d.deviceId}>
															{placementLabel(d)}
														</SelectItem>
													))}
												</SelectGroup>
											),
										)}
									</SelectContent>
								</Select>
								<FieldDescription
									id={`${id}-device-hint`}
									className={noDevice ? "text-destructive" : undefined}
								>
									{placementDescription(device, noDevice)}
								</FieldDescription>
							</Field>
						) : null}

						{withFolder ? (
							<StartFromField
								projectId={projectId}
								value={baseRef}
								onChange={setBaseRef}
							/>
						) : null}

						<Field
							orientation="horizontal"
							data-invalid={stopInvalid || undefined}
							className="items-start"
						>
							<Switch
								id={`${id}-on`}
								checked={stop.on}
								className="mt-0.5"
								onCheckedChange={(on) =>
									setStop((current) => ({ ...current, on }))
								}
							/>
							<FieldContent>
								<FieldLabel htmlFor={`${id}-on`}>Stop at a time</FieldLabel>
								<FieldDescription
									id={`${id}-hint`}
									aria-live="polite"
									className={stopInvalid ? "text-destructive" : undefined}
								>
									{!stop.on ? (
										"The run goes until the flow ends."
									) : stopAt === null ? (
										"Enter a time, for example 07:00."
									) : (
										<>
											Stops{" "}
											<LocalTime
												at={stopAt}
												className="font-medium text-foreground"
											>
												{dayWord(stopAt, now)}, {formatDayTime(stopAt)}
											</LocalTime>{" "}
											(in {waitedText(stopAt - now)}). No new step starts after
											that.
										</>
									)}
								</FieldDescription>
							</FieldContent>
							<Input
								id={`${id}-time`}
								type="time"
								value={stop.time}
								disabled={!stop.on}
								aria-label="Stop time"
								aria-invalid={stopInvalid}
								aria-describedby={`${id}-hint`}
								className="w-28 shrink-0 font-mono tabular-nums"
								onChange={(event) =>
									setStop({ on: true, time: event.target.value })
								}
							/>
						</Field>

						{testing ? null : (
							<CleanerWaitField
								id={id}
								minutes={wait}
								onChange={setWait}
								from="now"
								{...(waits && preview.isSuccess
									? {
											hint: waitHint(preview.data.pick),
											forecast: (
												<ForecastBars
													hours={preview.data.hours}
													picked={waitsFor}
												/>
											),
										}
									: {})}
							/>
						)}
					</>
				}
			/>

			<DialogFooter>
				{canReuse ? (
					<Button
						type="button"
						variant="ghost"
						className="sm:mr-auto"
						onClick={() => setValues({ ...values, ...lastValues })}
					>
						<HistoryIcon data-icon="inline-start" />
						Use last run's values
					</Button>
				) : null}
				<DialogClose render={<Button variant="outline" type="button" />}>
					Cancel
				</DialogClose>
				<Button
					type="submit"
					disabled={invalid || pending}
					title={
						noDevice
							? "None of your devices with this project is online."
							: missing.length > 0
								? `Fill in ${missing.map((input) => input.label || input.name).join(", ")} first.`
								: badInputs.length > 0
									? `Check the format of ${badInputs.map((input) => input.label || input.name).join(", ")} first.`
									: undefined
					}
				>
					{pending ? (
						<Spinner data-icon="inline-start" />
					) : testing ? (
						<FlaskConicalIcon data-icon="inline-start" />
					) : (
						<PlayIcon data-icon="inline-start" />
					)}
					{pending
						? "Starting…"
						: testing
							? "Start test"
							: waitsFor !== null
								? `Start about ${formatTime(waitsFor)}`
								: "Start"}
				</Button>
			</DialogFooter>
		</form>
	);
}

function waitHint(
	pick: { at: number; share: number; now: boolean } | null,
): string {
	if (pick === null) {
		return "No grid forecast for this computer now. The run starts now.";
	}
	if (pick.now) {
		return "This hour has the most sun and wind forecast. The run starts now.";
	}
	return `Starts about ${formatTime(pick.at)}, the hour with the most sun and wind forecast. You can start it sooner from Runs.`;
}

function SplitFields({
	split,
	main,
	settings,
}: {
	split: boolean;
	main: ReactNode;
	settings: ReactNode;
}) {
	if (!split) {
		return <FieldGroup className="gap-6">{settings}</FieldGroup>;
	}
	return (
		<div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
			<FieldGroup className="gap-6">{main}</FieldGroup>
			<FieldGroup className="gap-6 border-t pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-6">
				{settings}
			</FieldGroup>
		</div>
	);
}

function TestAlert({ test }: { test: StartTest }) {
	const pinned = Object.keys(test.marks.pinned);
	const skipped = Object.entries(test.marks.skipped);
	return (
		<Alert>
			<FlaskConicalIcon />
			<AlertTitle>{marksText(markCount(test.marks))}</AlertTitle>
			<AlertDescription>
				<ul className="flex flex-col gap-0.5">
					{pinned.length > 0 ? (
						<li>
							Pinned output:{" "}
							{pinned.map((nodeId, index) => (
								<span key={nodeId}>
									{index > 0 ? ", " : null}
									<code className="font-mono">{nodeId}</code>
								</span>
							))}
						</li>
					) : null}
					{skipped.length > 0 ? (
						<li>
							Skipped:{" "}
							{skipped.map(([nodeId, outcome], index) => (
								<span key={nodeId}>
									{index > 0 ? ", " : null}
									<code className="font-mono">{nodeId}</code> takes{" "}
									{outcomeLabel(outcome)}
								</span>
							))}
						</li>
					) : null}
				</ul>
				<p>
					{test.skippedGates.length > 0
						? "A skipped Gate does not ask. The steps after it run for real."
						: "Every other node runs for real."}
				</p>
			</AlertDescription>
		</Alert>
	);
}

function placementLabel(d: {
	name: string;
	thisDevice: boolean;
	offers?: string[];
	lastRun?: boolean;
}): string {
	const name = d.thisDevice
		? `${d.name} (this computer)`
		: d.lastRun
			? `${d.name} (last run)`
			: d.name;
	if (d.offers === undefined) return name;
	return d.offers.length === 0
		? `${name} · offers nothing`
		: `${name} · offers ${d.offers.join(", ")}`;
}

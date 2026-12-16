import {
	canStart,
	filledInputs,
	hasFolder,
	type InputTexts,
	inputProblem,
	missingInputs,
} from "@nightshift/client";
import {
	cronError,
	cronToTimeAndDays,
	type JsonValue,
	type Schedule,
} from "@nightshift/flows";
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
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@nightshift/ui/components/field";
import { Input } from "@nightshift/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { Spinner } from "@nightshift/ui/components/spinner";
import { Switch } from "@nightshift/ui/components/switch";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@nightshift/ui/components/tabs";
import {
	ToggleGroup,
	ToggleGroupItem,
} from "@nightshift/ui/components/toggle-group";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useSpaceMachines } from "@/features/devices";
import { CopyProjectHere, projectQueries } from "@/features/projects";
import { flowQueries } from "../queries";
import { BaseRefCombobox, FlowInputFields } from "../start";
import { formProblem } from "./form-problem";
import { hasProject } from "./project-copy";
import { scheduleQueries } from "./queries";
import { ScheduleCleaner, WhenLine } from "./schedule-cleaner";
import { freeId } from "./schedule-id";
import { useScheduleWait } from "./schedule-wait";
import type { When } from "./schedule-when";
import {
	cronOf,
	DEFAULT_STOP,
	DEFAULT_TIME,
	EVERY_DAY,
	initialWhen,
	WEEK,
	WEEKDAYS,
} from "./schedule-when";
import { StartLateField } from "./start-late-field";
import { WebhookFields, webhookAddress } from "./webhook-fields";
import {
	initialWebhook,
	isTemplate,
	webhookInputs,
	webhookProblem,
	webhookSchedule,
} from "./webhook-form";

const NO_FLOW = "-";

function textsOf(values: Readonly<Record<string, JsonValue>>): InputTexts {
	const texts: InputTexts = {};
	for (const [name, value] of Object.entries(values)) {
		if (value === null) continue;
		texts[name] =
			typeof value === "string" ? value : JSON.stringify(value, null, 2);
	}
	return texts;
}

type Trigger = "times" | "webhook";

export function ScheduleForm({
	projectId,
	schedule,
	flow: firstFlow,
	takenIds,
	mayChange,
	saving,
	onSave,
}: {
	projectId: string;
	schedule: Schedule | null;
	flow?: string;
	takenIds: readonly string[];
	mayChange: boolean;
	saving: boolean;
	onSave: (schedule: Schedule) => void;
}) {
	const id = useId();
	const list = useQuery(flowQueries.list(projectId));
	const flowNames = (list.data ?? []).map((flow) => flow.name);
	const [trigger, setTrigger] = useState<Trigger>(
		schedule?.webhook ? "webhook" : "times",
	);
	const [webhook, setWebhook] = useState(() => initialWebhook(schedule));
	const [flow, setFlow] = useState(
		schedule ? (schedule.flow ?? NO_FLOW) : (firstFlow ?? ""),
	);
	const startsFlow = !(trigger === "webhook" && flow === NO_FLOW);
	const chosen =
		(flow === NO_FLOW ? "" : flow) ||
		list.data?.find(canStart)?.name ||
		flowNames[0] ||
		"";
	const [values, setValues] = useState<InputTexts>(() =>
		textsOf(schedule?.inputs ?? {}),
	);
	const [when, setWhen] = useState<When>(() => initialWhen(schedule));
	const [stop, setStop] = useState(() => ({
		on: schedule ? schedule.stopAt !== undefined : true,
		time: schedule?.stopAt ?? DEFAULT_STOP,
	}));
	const [baseRef, setBaseRef] = useState(schedule?.baseRef ?? "");
	const [late, setLate] = useState(
		schedule?.lateMinutes === undefined ? "" : String(schedule.lateMinutes),
	);
	const [wait, setWait] = useScheduleWait(schedule);
	const machines = useSpaceMachines();
	const project = useQuery(projectQueries.list()).data?.find(
		(p) => p.id === projectId,
	);
	const runsOnMachine = machines?.starter ?? null;
	const withFolder = project ? hasFolder(project) : true;
	const here = hasProject(runsOnMachine, projectId, withFolder);

	const chosenItem = startsFlow
		? list.data?.find((item) => item.name === chosen)
		: undefined;
	const inputs = chosenItem?.inputs ?? [];
	const cron = trigger === "times" ? cronOf(when) : null;
	const cronProblem = cron === null ? null : cronError(cron);
	const preview = useQuery({
		...scheduleQueries.preview(cron ?? ""),
		enabled: cron !== null && cronProblem === null,
	});
	const missing = missingInputs(inputs, values);
	const badInputs = inputs.filter((input) => {
		const text = values[input.name];
		if (trigger === "webhook" && text && isTemplate(text)) return false;
		return inputProblem(input, text) !== null;
	});
	const stopInvalid = stop.on && !/^([01]\d|2[0-3]):[0-5]\d$/.test(stop.time);
	const whenProblem =
		trigger === "webhook"
			? webhookProblem(webhook, startsFlow)
			: cron === null
				? when.mode === "simple"
					? "Choose a time and at least one day."
					: "Enter a cron expression."
				: cronProblem
					? `This cron expression is not valid: ${cronProblem}`
					: null;
	const problem = formProblem({
		noFlow: startsFlow && chosen === "",
		whenProblem,
		missing,
		badInputs,
		stopInvalid,
	});

	const scheduleId =
		schedule?.id ??
		freeId(
			startsFlow
				? chosen
				: webhook.signal.name ||
						(webhook.scorePullRequests ? "pull-requests" : "webhook"),
			takenIds,
		);

	const save = () => {
		if (problem !== null || !mayChange || saving) return;
		const ref = withFolder ? baseRef.trim() : "";
		const shared = {
			id: scheduleId,
			...(stop.on ? { stopAt: stop.time } : {}),
			...(ref === "" ? {} : { baseRef: ref }),
			...(wait === "" || !startsFlow
				? {}
				: { cleanerWaitMinutes: Number(wait) }),
			enabled: schedule?.enabled ?? true,
		};
		if (trigger === "times") {
			if (cron === null) return;
			onSave({
				...shared,
				flow: chosen,
				inputs: filledInputs(inputs, values),
				cron,
				...(late === "" ? {} : { lateMinutes: Number(late) }),
			});
			return;
		}
		onSave({
			...shared,
			...(startsFlow ? { flow: chosen } : {}),
			inputs: startsFlow ? webhookInputs(inputs, values) : {},
			...webhookSchedule(webhook),
		});
	};

	const setMode = (mode: When["mode"]) => {
		if (mode === when.mode) return;
		if (mode === "cron") {
			setWhen({ mode: "cron", cron: cron ?? "0 22 * * *" });
		} else if (when.mode === "cron") {
			const simple = cronToTimeAndDays(when.cron);
			setWhen(
				simple
					? { mode: "simple", ...simple }
					: { mode: "simple", time: DEFAULT_TIME, days: EVERY_DAY },
			);
		}
	};

	return (
		<form
			className="contents"
			onSubmit={(event) => {
				event.preventDefault();
				save();
			}}
		>
			<DialogHeader>
				<DialogTitle>{schedule ? "Edit schedule" : "New schedule"}</DialogTitle>
				<DialogDescription>
					Choose a flow and when it runs. Night Shift starts it for you.
				</DialogDescription>
			</DialogHeader>

			<div className="grid gap-6 md:grid-cols-2">
				<FieldGroup className="gap-6">
					<Tabs
						value={trigger}
						onValueChange={(value) => setTrigger(value as Trigger)}
					>
						<TabsList className="w-full" aria-label="When it starts">
							<TabsTrigger value="times">At set times</TabsTrigger>
							<TabsTrigger value="webhook">When a webhook arrives</TabsTrigger>
						</TabsList>
					</Tabs>

					<Field
						data-invalid={
							(chosenItem !== undefined && !canStart(chosenItem)) || undefined
						}
					>
						<FieldLabel htmlFor={`${id}-flow`}>Flow</FieldLabel>
						<NativeSelect
							id={`${id}-flow`}
							value={startsFlow ? chosen : NO_FLOW}
							disabled={flowNames.length === 0 && trigger === "times"}
							className="w-full font-mono"
							onChange={(event) => setFlow(event.target.value)}
						>
							{flowNames.length === 0 ? (
								<NativeSelectOption value="">No flows yet</NativeSelectOption>
							) : null}
							{(list.data ?? []).map((item) => (
								<NativeSelectOption key={item.name} value={item.name}>
									{item.name}
									{canStart(item) ? "" : " (has errors)"}
								</NativeSelectOption>
							))}
							{trigger === "webhook" ? (
								<NativeSelectOption value={NO_FLOW}>
									No flow, only wake waiting runs
								</NativeSelectOption>
							) : null}
						</NativeSelect>
						{chosenItem && !canStart(chosenItem) ? (
							<FieldError>
								This flow has errors. Fix them, or the schedule cannot start it.
							</FieldError>
						) : null}
					</Field>

					{trigger === "webhook" && inputs.length > 0 ? (
						<FieldDescription className="-mb-3">
							A value can read the webhook, for example{" "}
							<code className="font-mono">{"{{event.body.number}}"}</code> or{" "}
							<code className="font-mono">
								{"{{event.headers.x-github-event}}"}
							</code>
							.
						</FieldDescription>
					) : null}
					<FlowInputFields
						idPrefix={id}
						inputs={inputs}
						values={values}
						onChange={setValues}
						templates={trigger === "webhook"}
					/>

					{trigger === "webhook" ? (
						<WebhookFields
							idPrefix={id}
							address={webhookAddress(projectId, scheduleId)}
							value={webhook}
							onChange={setWebhook}
						/>
					) : null}

					{trigger === "times" ? (
						<FieldSet className="gap-3">
							<FieldLegend variant="label" className="mb-0">
								When
							</FieldLegend>
							<Tabs
								value={when.mode}
								onValueChange={(mode) => setMode(mode as When["mode"])}
							>
								<TabsList className="w-full">
									<TabsTrigger value="simple">Time and days</TabsTrigger>
									<TabsTrigger value="cron">Cron</TabsTrigger>
								</TabsList>
								<TabsContent
									value="simple"
									className="flex flex-col gap-3 pt-1"
								>
									{when.mode === "simple" ? (
										<>
											<Field>
												<FieldLabel htmlFor={`${id}-time`}>
													Start time
												</FieldLabel>
												<Input
													id={`${id}-time`}
													type="time"
													value={when.time}
													className="w-full font-mono tabular-nums"
													onChange={(event) =>
														setWhen({ ...when, time: event.target.value })
													}
												/>
											</Field>
											<div className="flex items-center gap-2">
												<span className="text-sm text-muted-foreground">
													Days
												</span>
												<div className="ml-auto flex gap-1">
													<Button
														type="button"
														size="sm"
														variant="ghost"
														onClick={() =>
															setWhen({ ...when, days: EVERY_DAY })
														}
													>
														Every day
													</Button>
													<Button
														type="button"
														size="sm"
														variant="ghost"
														onClick={() => setWhen({ ...when, days: WEEKDAYS })}
													>
														Weekdays
													</Button>
												</div>
											</div>
											<ToggleGroup
												multiple
												variant="outline"
												size="sm"
												spacing={0}
												aria-label="Days"
												className="w-full"
												value={when.days.map(String)}
												onValueChange={(days) =>
													setWhen({
														...when,
														days: days.map(Number).sort((a, b) => a - b),
													})
												}
											>
												{WEEK.map(({ day, short, long }) => (
													<ToggleGroupItem
														key={day}
														value={String(day)}
														aria-label={long}
														className="flex-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
													>
														{short}
													</ToggleGroupItem>
												))}
											</ToggleGroup>
										</>
									) : null}
								</TabsContent>
								<TabsContent value="cron" className="pt-1">
									{when.mode === "cron" ? (
										<Field data-invalid={cronProblem !== null || undefined}>
											<FieldLabel htmlFor={`${id}-cron`} className="sr-only">
												Cron expression
											</FieldLabel>
											<Input
												id={`${id}-cron`}
												value={when.cron}
												placeholder="0 22 * * 1-5"
												className="font-mono"
												autoComplete="off"
												spellCheck={false}
												aria-invalid={cronProblem !== null}
												aria-describedby={`${id}-when`}
												onChange={(event) =>
													setWhen({ mode: "cron", cron: event.target.value })
												}
											/>
											<FieldDescription>
												For example, 0 22 * * 1-5 runs at 22:00 on weekdays.
												Times are in this computer's time zone.
											</FieldDescription>
										</Field>
									) : null}
								</TabsContent>
							</Tabs>
							<FieldDescription
								id={`${id}-when`}
								aria-live="polite"
								className={cronProblem ? "text-destructive" : undefined}
							>
								{cronProblem ? (
									`Not valid: ${cronProblem}`
								) : preview.data && preview.data.times.length > 0 ? (
									<WhenLine
										description={preview.data.description}
										times={preview.data.times}
										time={when.mode === "simple" ? when.time : null}
										wait={startsFlow ? wait : ""}
									/>
								) : preview.data ? (
									"This schedule never runs."
								) : (
									" "
								)}
							</FieldDescription>
						</FieldSet>
					) : null}
				</FieldGroup>
				<FieldGroup className="gap-6 border-t pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-6">
					{startsFlow ? (
						<ScheduleCleaner
							id={id}
							trigger={trigger}
							when={when}
							nextStart={preview.data?.times[0] ?? null}
							wait={wait}
							onWait={setWait}
						/>
					) : null}
					<div className="flex flex-col gap-3">
						<Field
							orientation="horizontal"
							data-invalid={stopInvalid || undefined}
							className="items-start"
						>
							<Switch
								id={`${id}-stop`}
								checked={stop.on}
								className="mt-0.5"
								onCheckedChange={(on) =>
									setStop((current) => ({ ...current, on }))
								}
							/>
							<FieldContent>
								<FieldLabel htmlFor={`${id}-stop`}>
									Stop by a set time
								</FieldLabel>
								<FieldDescription>
									{stop.on
										? `After ${stop.time || "…"}, the run starts no new steps and stops.`
										: "Each run continues until the flow is done."}
								</FieldDescription>
							</FieldContent>
						</Field>
						{stop.on ? (
							<Field data-invalid={stopInvalid || undefined}>
								<FieldLabel htmlFor={`${id}-stop-time`}>Stop by</FieldLabel>
								<Input
									id={`${id}-stop-time`}
									type="time"
									value={stop.time}
									aria-invalid={stopInvalid}
									className="w-full font-mono tabular-nums"
									onChange={(event) =>
										setStop({ on: true, time: event.target.value })
									}
								/>
							</Field>
						) : null}
					</div>

					{trigger === "times" ? (
						<StartLateField id={id} late={late} onLate={setLate} />
					) : null}

					{machines && (!here || runsOnMachine?.online === false) ? (
						<Field data-invalid>
							{!here && runsOnMachine?.thisDevice && project ? (
								<CopyProjectHere project={project} />
							) : !here ? (
								<FieldError>
									{runsOnMachine?.name} does not have this project. The schedule
									cannot start until it does.
								</FieldError>
							) : (
								<FieldError>
									{runsOnMachine?.name} is offline now. The run cannot start
									until it is back.
								</FieldError>
							)}
						</Field>
					) : null}

					{withFolder ? (
						<Field>
							<FieldLabel htmlFor={`${id}-base`}>
								Start from
								<span className="font-normal text-muted-foreground">
									(optional)
								</span>
							</FieldLabel>
							<BaseRefCombobox
								id={`${id}-base`}
								projectId={projectId}
								value={baseRef}
								placeholder="The current branch"
								onChange={setBaseRef}
							/>
						</Field>
					) : null}
				</FieldGroup>
			</div>

			<DialogFooter className="items-center">
				<p className="text-xs text-muted-foreground sm:mr-auto">
					{problem ??
						(machines
							? machines.starterIsHost
								? `Runs on the Host · ${machines.starter.name}`
								: "Runs on this computer"
							: null)}
				</p>
				<DialogClose render={<Button variant="outline" type="button" />}>
					Cancel
				</DialogClose>
				<Button
					type="submit"
					disabled={problem !== null || !mayChange || saving}
				>
					{saving ? <Spinner data-icon="inline-start" /> : null}
					{saving ? "Saving…" : schedule ? "Save" : "Add schedule"}
				</Button>
			</DialogFooter>
		</form>
	);
}

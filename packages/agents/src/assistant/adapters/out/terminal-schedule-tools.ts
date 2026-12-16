import { type JsonValue, scheduleSchema } from "@nightshift/flows";
import { formatDateTime, iso } from "@nightshift/time";
import { toolDefinition } from "@tanstack/ai";
import type { BridgedTool } from "../../../port";
import { field } from "../../domain/authoring";
import {
	NEXT_TIMES,
	SCHEDULE_TOOLS,
	type ScheduleChange,
	savedSchedule,
	scheduleRow,
	type TerminalSchedulePort,
	withChange,
} from "../../domain/terminal-schedules";
import type { TerminalProject } from "../../terminal";

const projectProperty = {
	type: "string",
	description:
		"The project: its id or name from list_projects. Leave it out for the project of the folder you work in.",
};

const idProperty = {
	type: "string",
	description:
		"The schedule's id: lowercase letters, digits and -. Example: nightly-review.",
};

function textOr(args: unknown, key: string): string | undefined {
	const value = field(args, key);
	if (value === undefined || value === null) return undefined;
	if (typeof value !== "string" || value.trim() === "") {
		throw new Error(`Give \`${key}\` as text.`);
	}
	return value.trim();
}

function idOf(args: unknown): string {
	const id = scheduleSchema.shape.id.safeParse(field(args, "id"));
	if (!id.success) {
		throw new Error(
			"Give the schedule's id in `id`: lowercase letters, digits and -. Example: nightly-review.",
		);
	}
	return id.data;
}

function changeOf(args: unknown): ScheduleChange {
	const inputs = field(args, "inputs");
	if (
		inputs !== undefined &&
		(typeof inputs !== "object" || inputs === null || Array.isArray(inputs))
	) {
		throw new Error(
			'Give `inputs` as an object of input names and values, for example {"issue": "Fix the login"}.',
		);
	}
	const enabled = field(args, "enabled");
	if (enabled !== undefined && typeof enabled !== "boolean") {
		throw new Error("Give `enabled` as true or false.");
	}
	const flow = textOr(args, "flow");
	const cron = textOr(args, "cron");
	const timeZone = textOr(args, "time_zone");
	return {
		id: idOf(args),
		...(flow !== undefined ? { flow } : {}),
		...(cron !== undefined ? { cron } : {}),
		...(timeZone !== undefined ? { timeZone } : {}),
		...(inputs !== undefined
			? { inputs: inputs as Record<string, JsonValue> }
			: {}),
		...(enabled !== undefined ? { enabled } : {}),
	};
}

function onClock(at: number, timeZone: string | undefined): string {
	return timeZone ? `${formatDateTime(at, timeZone)} (${timeZone})` : iso(at);
}

export function terminalScheduleTools(
	port: TerminalSchedulePort,
	projectOf: (args: unknown) => Promise<TerminalProject>,
): BridgedTool[] {
	return [
		toolDefinition({
			name: SCHEDULE_TOOLS.listSchedules,
			description:
				"The schedules of the project: the flow each starts, its cron or webhook, its time zone and inputs, whether it is on, its next start and how its last start went.",
			inputSchema: {
				type: "object",
				properties: { project: projectProperty },
			},
		}).server(async (args: unknown) => {
			const project = await projectOf(args);
			const schedules = await port.schedules(project.id);
			return schedules.length > 0
				? JSON.stringify(schedules.map(scheduleRow), null, 2)
				: `The project "${project.name}" has no schedules yet.`;
		}),
		toolDefinition({
			name: SCHEDULE_TOOLS.saveSchedule,
			description:
				"Add a schedule that starts a flow at set times, or change one by its id: only the fields you give change. Returns its next start times, so check that they are what the person wants. A schedule with problems is refused, and nothing changes.",
			inputSchema: {
				type: "object",
				properties: {
					project: projectProperty,
					id: idProperty,
					flow: {
						type: "string",
						description: "The name of the flow it starts.",
					},
					cron: {
						type: "string",
						description:
							"When it starts, as a 5-part cron line. Example: 30 11 * * * is every day at 11:30.",
					},
					time_zone: {
						type: "string",
						description:
							"The clock of the cron line, as an IANA time zone. Example: Europe/Amsterdam. Give the person's time zone for a new schedule.",
					},
					inputs: {
						type: "object",
						description: "The values of the flow's inputs, by name.",
					},
					enabled: {
						type: "boolean",
						description: "false keeps the schedule but stops its starts.",
					},
				},
				required: ["id"],
			},
		}).server(async (args: unknown) => {
			const change = changeOf(args);
			const project = await projectOf(args);
			const current = await port.schedules(project.id);
			const { schedules, added } = withChange(current, change);
			const saved = schedules.find((schedule) => schedule.id === change.id);
			if (added && (!change.flow || !change.cron)) {
				throw new Error(
					"A new schedule needs `flow` and `cron`. To change a schedule, give the id of one that list_schedules lists.",
				);
			}
			const timeZone = saved?.timeZone;
			const preview = saved?.cron
				? await port.nextTimes(saved.cron, timeZone)
				: null;
			if (preview?.error) {
				return `Refused: the cron line "${saved?.cron}" does not read: ${preview.error} Nothing changed.`;
			}
			const issues = (await port.saveSchedules(project.id, schedules)).filter(
				(issue) => !issue.scheduleId || issue.scheduleId === change.id,
			);
			const errors = issues.filter((issue) => issue.severity === "error");
			if (errors.length > 0) {
				await port.saveSchedules(project.id, current.map(savedSchedule));
				return [
					"Refused: the schedule has problems. Nothing changed.",
					...errors.map((issue) => `- ${issue.message}`),
				].join("\n");
			}
			const times = (preview?.times ?? []).slice(0, NEXT_TIMES);
			return [
				`${added ? "Added" : "Changed"} the schedule "${change.id}" of "${project.name}": it starts ${saved?.flow ?? "its flow"}${preview?.description ? ` ${preview.description.charAt(0).toLowerCase()}${preview.description.slice(1)}` : ""}${saved?.enabled === false ? ", but it is off" : ""}.`,
				...(times.length > 0
					? ["Next starts:", ...times.map((at) => `- ${onClock(at, timeZone)}`)]
					: []),
				...issues.map((issue) => `Warning: ${issue.message}`),
			].join("\n");
		}),
		toolDefinition({
			name: SCHEDULE_TOOLS.removeSchedule,
			description:
				"Remove a schedule of the project by its id. Its flow and runs stay. To stop its starts for a while, save it with enabled false instead.",
			inputSchema: {
				type: "object",
				properties: { project: projectProperty, id: idProperty },
				required: ["id"],
			},
		}).server(async (args: unknown) => {
			const id = idOf(args);
			const project = await projectOf(args);
			const current = await port.schedules(project.id);
			if (!current.some((schedule) => schedule.id === id)) {
				return `The project "${project.name}" has no schedule "${id}". Call ${SCHEDULE_TOOLS.listSchedules} for the ids.`;
			}
			await port.saveSchedules(
				project.id,
				current.filter((schedule) => schedule.id !== id).map(savedSchedule),
			);
			return `Removed the schedule "${id}" of "${project.name}".`;
		}),
	];
}

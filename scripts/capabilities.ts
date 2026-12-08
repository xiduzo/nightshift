import { APP_DESKTOP } from "./capabilities/apps-desktop";
import { APP_INSIGHTS } from "./capabilities/apps-insights";
import { APP_LANDING } from "./capabilities/apps-landing";
import { APP_MOBILE } from "./capabilities/apps-mobile";
import { APP_SERVER } from "./capabilities/apps-server";
import { APP_WEB } from "./capabilities/apps-web";
import { MECHANISM, WIRING } from "./capabilities/kinds";
import { PACKAGE_AGENTS } from "./capabilities/packages-agents";
import { PACKAGE_API } from "./capabilities/packages-api";
import { PACKAGE_AUTH } from "./capabilities/packages-auth";
import { PACKAGE_CLIENT } from "./capabilities/packages-client";
import { PACKAGE_DAEMON } from "./capabilities/packages-daemon";
import { PACKAGE_DB } from "./capabilities/packages-db";
import { PACKAGE_DEVICES } from "./capabilities/packages-devices";
import { PACKAGE_ENGINE } from "./capabilities/packages-engine";
import { PACKAGE_FLOWS } from "./capabilities/packages-flows";
import { PACKAGE_INSIGHTS } from "./capabilities/packages-insights";
import { PACKAGE_NOTIFICATIONS } from "./capabilities/packages-notifications";
import { PACKAGE_SEMCONV } from "./capabilities/packages-semconv";
import { PACKAGE_TELEMETRY } from "./capabilities/packages-telemetry";

export const CAPABILITIES = {
	access: {
		word: "Member",
		meaning:
			"Who a Person is and what they may do: sign-in, two-factor sign-in, roles, who may use a Host.",
	},
	agents: {
		word: "Agent Profile",
		meaning:
			"The agents of a computer: harnesses, deciders, profiles and their setup.",
	},
	decider: {
		word: "Decider",
		meaning:
			"The models that decide for a Decision or a Value node: which one, its default model and setup.",
	},
	assistant: {
		word: "Built-in agent",
		meaning:
			"Night Shift's own agents: a suggestion for a field, the chat about a flow, what an answer cost.",
	},
	dashboard: {
		word: "Dashboard",
		meaning:
			"The numbers of a Space or a Project, computed from its Runs: how a Run compares with the usual Runs of its Flow, in time, cost and energy, and the forecast of a running Run.",
	},
	devices: {
		word: "Device",
		meaning:
			"The computers that run Night Shift: this computer, pairing, Hosts and Offers.",
	},
	energy: {
		word: "Cleaner hour",
		meaning:
			"What a step and a run use, and the cleaner hours of the grid: the meter of this computer, the estimate of a model, the grid forecast and the place of a computer.",
	},
	flows: {
		word: "Flow",
		meaning:
			"The flows of a Project: keep, edit, save, import and export them.",
	},
	gates: {
		word: "Gate",
		meaning:
			"The questions that wait for a person: the Needs-you inbox and the answer.",
	},
	knowledge: {
		word: "Knowledge",
		meaning:
			"What a Project knows: its sources, its learnings, the search, and what an agent reads of it.",
	},
	notifications: {
		word: "Notification settings",
		meaning: "Whom Night Shift tells, about what, and on which screen.",
	},
	projects: {
		word: "Project",
		meaning: "Projects, their folders and their Clones.",
	},
	runs: {
		word: "Run",
		meaning:
			"A Run from start to end: start it or let it wait for a cleaner hour, place it, read it, act on it, and clean up what it left.",
	},
	schedules: {
		word: "Schedule",
		meaning: "When a flow runs on its own: at set times or on a webhook.",
	},
	secrets: {
		word: "Secret",
		meaning: "The values a flow reads by name, and the scope of each.",
	},
	settings: {
		word: "Setting",
		meaning:
			"The configuration of one computer: settings, connections, CLI tools and profiles in its Device document.",
	},
	"space-move": {
		word: "Space move",
		meaning:
			"Projects that go from one Space to another as one operation: a person's move, the merge on join and the split on leave.",
	},
	spaces: {
		word: "Space",
		meaning: "Spaces, their Members and their invitations.",
	},
	spend: {
		word: "Spend",
		meaning:
			"What the flows cost and use, and where a change saves money or energy.",
	},
	widgets: {
		word: "Widget",
		meaning:
			"What a Phone shows outside the app: the home screen widget and a followed run on the lock screen.",
	},
} as const satisfies Record<string, { word: string; meaning: string }>;

export const INSIGHTS_CAPABILITIES = {
	days: "Runs per day, how runs end, and the guards that stopped them.",
	feedback: "What people answer about their runs.",
	funnel: "The steps an install takes, and where installs stop.",
	ingest: "The rules that take a usage event in, or refuse it.",
	ladders: "Where the work lands on the ladders.",
	mix: "The agents, systems and versions of the installs.",
	overview: "The numbers at a glance, and the installs to look at.",
	proof: "The numbers that show Night Shift does its work.",
	reports: "The usage numbers, as the admin pages ask for them.",
	retention: "The installs that come back.",
} as const satisfies Record<string, string>;

export const LANDING_CAPABILITIES = {
	download:
		"The files of the latest release, and the one for a person's computer.",
	pitch: "What Night Shift does, for a person who does not have it yet.",
} as const satisfies Record<string, string>;

export type Capability =
	| keyof typeof CAPABILITIES
	| keyof typeof INSIGHTS_CAPABILITIES
	| keyof typeof LANDING_CAPABILITIES;

export { MECHANISM, WIRING };

export type Place = Capability | typeof MECHANISM | typeof WIRING;

export const VERTICALS: Record<string, Record<string, Place>> = {
	"apps/desktop": APP_DESKTOP,
	"apps/insights": APP_INSIGHTS,
	"apps/landing": APP_LANDING,
	"apps/mobile": APP_MOBILE,
	"apps/server": APP_SERVER,
	"apps/web": APP_WEB,
	"packages/agents": PACKAGE_AGENTS,
	"packages/api": PACKAGE_API,
	"packages/auth": PACKAGE_AUTH,
	"packages/client": PACKAGE_CLIENT,
	"packages/daemon": PACKAGE_DAEMON,
	"packages/db": PACKAGE_DB,
	"packages/devices": PACKAGE_DEVICES,
	"packages/engine": PACKAGE_ENGINE,
	"packages/flows": PACKAGE_FLOWS,
	"packages/insights": PACKAGE_INSIGHTS,
	"packages/notifications": PACKAGE_NOTIFICATIONS,
	"packages/semconv": PACKAGE_SEMCONV,
	"packages/telemetry": PACKAGE_TELEMETRY,
};

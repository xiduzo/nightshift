import type {
	CliCheck,
	CliToolCheck,
	HarnessModels,
	HarnessName,
	McpServerConfig,
	McpTestResult,
} from "@nightshift/agents";
import type { DeviceKeyAccess, RequestAccess } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { Devices, HostExchange, Offers } from "@nightshift/devices";
import type {
	ConfigUse,
	Engine,
	GitInstall,
	Knowledge,
	OllamaService,
	PersonActor,
	ToolLaunchers,
	UsageMoment,
} from "@nightshift/engine";
import type { AgentSetup, DeciderSetup } from "@nightshift/engine/agents";
import type {
	GitHubAsks,
	ProjectCopies,
	ProjectReadiness,
} from "@nightshift/engine/projects";
import type {
	CliToolStore,
	ConnectionStore,
	DeviceConfigUseCases,
	ProfileStore,
	SettingsStore,
} from "@nightshift/engine/settings";
import type { AssistantService } from "@nightshift/flows";
import type { Notifications } from "@nightshift/notifications";

export type Context = Services & {
	access: RequestAccess;
	fromThisComputer: boolean;
	deviceKey: DeviceKeyAccess | null;
	deviceVersion: number | null;
	askedHost: string | null;
	requireTwoFactor: boolean;
	setLogin(
		personId: string,
		input: {
			email: string;
			password: string;
			name?: string;
			resetTwoFactor?: boolean;
		},
	): Promise<{ email: string }>;
	hasLogin(personId: string): Promise<boolean>;
};

export type Services = {
	devices: Devices;
	exchange: HostExchange;
	offers: Offers;
	db: Database;
	engine: Engine;
	settings: SettingsStore;
	notifications: Notifications;
	connections: ConnectionStore;
	cliTools: CliToolStore;
	toolLaunchers: Pick<ToolLaunchers, "signIn" | "signedInAt" | "forget">;
	profiles: ProfileStore;
	deviceConfig: DeviceConfigUseCases;
	configUse: ConfigUse;
	knowledge: Knowledge;
	ollama: Pick<OllamaService, "endpoint" | "status" | "models" | "pull">;
	assistant: AssistantService;
	checks: {
		harness(harness: HarnessName, bin: string): Promise<CliCheck>;
		customAgent(command: string, label: string): Promise<CliCheck>;
		cli(name: string): Promise<CliToolCheck>;
		programs(): Promise<string[]>;
		mcp(config: McpServerConfig, redact: string[]): Promise<McpTestResult>;
		models(harness: HarnessName, bin: string): Promise<HarnessModels>;
	};
	agentSetup: Pick<
		AgentSetup,
		"status" | "install" | "signIn" | "sendCode" | "cancel"
	>;
	deciderSetup: Pick<
		DeciderSetup,
		"status" | "installOllama" | "useLocal" | "useTypesafe" | "cancel"
	>;
	projectSetup: {
		check(path: string): Promise<ProjectReadiness>;
		setUpGit(input: {
			path: string;
			name?: string;
			email?: string;
		}): Promise<ProjectReadiness>;
		installGit(actor: PersonActor): Promise<GitInstall>;
		chooseFolder(prompt: string): Promise<string | null>;
		folderPicker: boolean;
		gitHub: GitHubAsks;
		copies: ProjectCopies;
	};
	usage: {
		note(moment: UsageMoment): void;
		outbox(): Promise<{ waiting: unknown[]; lastSent: unknown[] }>;
		catalog(): { events: { name: string; attributes: string[] }[] };
		resetId(): Promise<{ ok: true }>;
	};
	daemon: {
		dataDir: string;
		device: { id: string; name: string; ownerId: string };
		lease: { host: string; pid: number; epoch: number; since: number };
	};
};

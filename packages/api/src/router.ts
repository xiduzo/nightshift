import type { RouterClient } from "@orpc/server";
import { z } from "zod";
import { assistant } from "./assistant";
import { dashboard } from "./dashboard";
import { account, devices, hostPeer, offers } from "./devices";
import { flows } from "./flows";
import { gates } from "./gates";
import { knowledge } from "./knowledge";
import { notifications } from "./notifications";
import { output } from "./output";
import { publicProcedure } from "./procedures";
import { projects } from "./projects";
import { runs } from "./runs";
import { schedules } from "./schedules";
import {
	agentSetup,
	cliTools,
	connections,
	deciderSetup,
	deciders,
	harnesses,
	ollama,
	profiles,
	programs,
	settings,
} from "./settings";
import { invitations, members, spaces } from "./spaces";
import { usage } from "./usage";

const peerRoutes = {
	pairing: hostPeer.pairing,
	link: hostPeer.link,
	sync: hostPeer.sync,
	archive: hostPeer.archive,
	leases: hostPeer.leases,
	secrets: hostPeer.secrets,
	projectSecrets: hostPeer.projectSecrets,
	spaceSecrets: hostPeer.spaceSecrets,
};

const workRoutes = {
	healthCheck: publicProcedure
		.route({ summary: "Answers OK while Night Shift runs." })
		.output(output(z.string()))
		.handler(() => "OK"),
	spaces,
	members,
	invitations,
	projects,
	knowledge,
	flows,
	gates,
	assistant,
	schedules,
	runs,
	notifications,
	dashboard,
};

const configRoutes = {
	settings,
	usage,
	connections,
	cliTools,
	programs,
	harnesses,
	agentSetup,
	deciderSetup,
	deciders,
	ollama,
	profiles,
	offers,
	devices: { ...devices, ...hostPeer.devices },
	account,
};

export const appRouter: typeof workRoutes &
	typeof configRoutes &
	typeof peerRoutes = {
	...workRoutes,
	...configRoutes,
	...peerRoutes,
};
export type AppRouterClient = RouterClient<typeof appRouter>;

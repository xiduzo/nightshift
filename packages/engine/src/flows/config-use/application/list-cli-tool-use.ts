import type {
	CliTool,
	CliToolStore,
	ConnectionStore,
	ProfileStore,
} from "../../../settings";
import { type FlowRef, flowUse, readSpaceFlows } from "../domain/flow-use";
import {
	type Asker,
	profilesNaming,
	sharedNames,
} from "../domain/secret-users";
import type { SpaceViews, ToolLogins, ToolSignIns } from "./ports";

export type ListCliToolUsePorts = {
	spaces: SpaceViews;
	connections: Pick<
		ConnectionStore,
		"secrets" | "projectSecrets" | "spaceSecrets"
	>;
	cliTools: Pick<CliToolStore, "list">;
	profiles: Pick<ProfileStore, "list">;
	toolLaunchers: ToolSignIns;
	logins: ToolLogins;
};

export type CliToolLoginState = {
	signsInHere: boolean;
	projects: {
		projectId: string;
		projectName: string;
		signedInAt: number | null;
	}[];
	missing: string[];
};

export type CliToolInUse = CliTool & {
	usedBy: FlowRef[];
	profiles: string[];
	signedInAt: number | null;
	loginState: CliToolLoginState | null;
};

export const listCliToolUse =
	(ports: ListCliToolUsePorts) =>
	async (request: { at: Asker }): Promise<CliToolInUse[]> => {
		const { at } = request;
		const space = ports.spaces.open(at);
		const use = flowUse(await readSpaceFlows(space));
		const tools = ports.cliTools.list();
		const references = tools.flatMap((tool) =>
			tool.login ? ports.logins.references(tool.login) : [],
		);
		const listed =
			references.length > 0
				? await ports.connections.secrets(at.actor, references)
				: null;
		const here = new Set(
			(listed?.secrets ?? []).flatMap((secret) =>
				secret.saved || secret.inEnv ? [secret.name] : [],
			),
		);
		const namesOf = sharedNames({
			space: () => ports.connections.spaceSecrets(at.actor, at.spaceId),
			project: (projectId) =>
				ports.connections.projectSecrets(at.actor, {
					spaceId: at.spaceId,
					projectId,
				}),
		});
		const kept =
			references.length > 0
				? await Promise.all(
						(await space.listProjects()).map(async (project) => ({
							project,
							names: await namesOf(project.id),
						})),
					)
				: [];
		const unknown =
			listed?.personal === "unavailable" ||
			kept.some(({ names }) => names === null);

		async function loginStateOf(
			tool: CliTool,
		): Promise<CliToolLoginState | null> {
			if (!tool.login) return null;
			const signs = tool.login.signIn !== undefined;
			const wanted = ports.logins.references(tool.login);
			const notHere = wanted.filter((name) => !here.has(name));
			const projectRows = await Promise.all(
				kept.flatMap(({ project, names }) =>
					names !== null &&
					wanted.some((name) => names.has(name)) &&
					notHere.every((name) => names.has(name))
						? [
								(async () => ({
									projectId: project.id,
									projectName: project.name,
									signedInAt: signs
										? await ports.toolLaunchers.signedInAt(
												tool.name,
												project.id,
											)
										: null,
								}))(),
							]
						: [],
				),
			);
			return {
				signsInHere:
					notHere.length === 0 || (unknown && projectRows.length === 0),
				projects: projectRows,
				missing: !unknown && projectRows.length === 0 ? notHere : [],
			};
		}

		const profiles = ports.profiles.list();
		return Promise.all(
			tools.map(async (tool) => ({
				...tool,
				usedBy: use.clis.get(tool.name) ?? [],
				profiles: profilesNaming(profiles, (p) => p.clis, tool.name),
				signedInAt: tool.login?.signIn
					? await ports.toolLaunchers.signedInAt(tool.name)
					: null,
				loginState: await loginStateOf(tool),
			})),
		);
	};
